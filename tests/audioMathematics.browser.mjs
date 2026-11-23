// Run a Vite server and headless Chrome as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/audio-mathematics'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (id) => `document.activeElement?.id === '${id}'`
const section = (id) => `section[aria-labelledby=${id}]`
const result = (id) => `${element(`${section(id)} [role=status]`)}?.textContent`

async function replaceText(selector, value) {
  await evaluate(`${element(selector)}.focus(); ${element(selector)}.select()`)
  await send('Input.insertText', { text: value })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#time-base` })
  await check(`${active('time-base')} && ${result('time-base')}.includes('15/8 ticks') && ${result('time-base')}.includes('2 ticks')`,
    'direct time-base formula link focuses the heading and shows its exact and rounded results')
  await check(`${element('#time-base')}.getBoundingClientRect().top >= ${element('.top-nav')}.getBoundingClientRect().bottom`,
    'formula heading clears the desktop sticky navigation')
  await check(`document.querySelectorAll('.audio-formula-entry form').length === 14 && [...document.querySelectorAll('.audio-formula-entry form')].every(
    (form) => form.querySelector('[role=status] dl dd') && form.querySelectorAll('label input, label select').length > 0)`,
    'the fourteen calculator defaults all render readouts and labeled controls')

  const rescale = section('time-base')
  await replaceText(`${rescale} input`, '-2')
  await evaluate(`${element(`${rescale} select`)}.focus()`)
  await press('Home', 'Home', 36)
  await check(`${result('time-base')}.includes('-15/4 ticks') && ${result('time-base')}.includes('Rounded destination-3 ticks')`,
    'keyboard changes a signed timestamp and selects toward-zero rounding')
  await press('ArrowDown', 'ArrowDown', 40)
  await check(`${result('time-base')}.includes('Rounded destination-4 ticks')`, 'rounding away from zero produces a different signed tick')
  await replaceText(`${rescale} label:nth-child(3) input`, '0')
  await check(`${result('time-base')}.includes('Time-base terms must be positive') && !${result('time-base')}.includes('Rounded destination')`,
    'a zero denominator surfaces an error and clears stale results')
  await enter(`${rescale} button`)
  await check(`${result('time-base')}.includes('1/720000 s')`, 'keyboard reset restores the pinned time-base example')

  const pcm = section('pcm-storage')
  await check(`['48,000', '96,000', '192,000 bytes', '1,536,000 bit/s'].every(value => ${result('pcm-storage')}.includes(value))`,
    '48 kHz, 16-bit stereo produces the required frame count, value count, payload and bitrate')
  await replaceText(`${pcm} label:nth-child(3) input`, '6')
  await check(`${result('pcm-storage')}.includes('48,000') && ${result('pcm-storage')}.includes('Duration1 s') && ${result('pcm-storage')}.includes('576,000 bytes')`,
    'increasing channel count changes byte size while preserving duration and sample frames')

  const memory = section('channel-memory')
  await replaceText(`${memory} label:nth-child(6) input`, '900719925474099312345')
  await check(`${result('channel-memory')}.includes('900,719,925,474,099,312,387') && ${result('channel-memory')}.includes('900,719,925,474,099,408,365')`,
    'packed and planar offsets beyond Number.MAX_SAFE_INTEGER display exactly')
  await replaceText(`${section('signal-level')} input`, '0, 0')
  await check(`${result('signal-level')}.includes('−∞ dBFS')`, 'silence has negative-infinite dBFS in the live calculator')

  await evaluate(`${element('#audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'segment sample alignment' })
  await check(`${element('.audio-search-results a')}?.textContent === 'Segment sample alignment' && ${element('.audio-search-results small')}?.textContent.includes('Formula')`,
    'reference search identifies the segment alignment entry as a formula')
  await enter('.audio-search-results a')
  await check(`${active('segment-alignment')} && ${element('.audio-math-plot path')}?.getAttribute('d').startsWith('M')`,
    'search opens and focuses the alignment calculator with its D3 plot')
  await check(`${result('segment-alignment')}.includes('93.75 units') && ${result('segment-alignment')}.includes('Timeline boundary error0 ms')`,
    'default segment boundaries explain the fractional target and exact timeline at eight seconds')
  await enter('.audio-math-plot summary')
  await check(`${element('.audio-math-plot details')}.open && document.querySelectorAll('.audio-math-plot tbody tr').length === 8 &&
    [...${element('.audio-math-plot tbody tr')}.cells].map((cell) => cell.textContent).join('|') === '4|64/3|0'`, 'keyboard reveals exact values for the eight plotted boundaries')
  await replaceText(`${section('segment-alignment')} label:nth-child(4) input`, '9007199254740994')
  await check(`${element('.audio-math-plot tbody th')}.textContent === '9,007,199,254,740,994' && document.querySelectorAll('.audio-math-plot tbody tr').length === 8 &&
    ${element('.audio-math-plot path')}.getAttribute('d').startsWith('M')`, 'large boundary indices retain exact labels and a bounded plot')
  await evaluate('history.back()')
  await check(active('time-base'), 'browser back restores focus to the preceding formula')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'Physics of Sound'`, 'adjacent chapter navigation returns to Physics of Sound')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: `${app}/#${route}#segment-alignment` })
  await check(`${active('segment-alignment')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${element('#segment-alignment')}.getBoundingClientRect().top >= ${element('.audio-sidebar')}.getBoundingClientRect().bottom`,
    '390 px layout contains the plot and clears the sticky mobile navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(active('practice'), 'mobile chapter navigation reaches the exercise')
  await enter(`${section('practice')} summary`)
  await check(`${element(`${section('practice')} details`)}.open && ${element(`${section('practice')} details`)}.textContent.includes('100 ms early')`,
    'keyboard reveals the 100 ms cumulative error answer')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
  } finally {
    close()
  }
}
