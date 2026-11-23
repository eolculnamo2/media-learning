// Run against a local Vite server and headless Chrome CDP.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5187'
const route = '/audio/audio-inside-iso-bmff-and-mp4'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const explorer = '#sample-table-explorer'
const trace = '#demux-trace'
const section = (anchor) => `section[aria-labelledby="${anchor.slice(1)}"]`
const facts = (value) => `document.querySelector('${section(explorer)} .audio-mp4-facts')?.textContent.includes(${JSON.stringify(value)})`
const readout = (value) => `document.querySelector('${section(trace)} .audio-mp4-stage')?.textContent.includes(${JSON.stringify(value)})`
const focused = (anchor) => `document.activeElement?.id === '${anchor.slice(1)}'`

async function setValue(selector, value) {
  await evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
}

async function selectTrack(value) {
  await evaluate(`(() => {
    const select = document.querySelector('${section(explorer)} select');
    select.value = '${value}';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated blank page before running the chapter')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#${route}${explorer}` })
  await check(focused(explorer), 'deep link focuses the sample table explorer')
  await check(`${facts('10,000 / 1,251')} && ${facts('[5,125,074, 5,125,434) · 360 B')}`, 'default AAC sample 10,000 shows the exact chunk and byte range')
  await check(`${readout('11 88')} && ${readout('48000 Hz · mono')}`, 'description 2 supplies mono AAC configuration')
  await check(`document.querySelectorAll('${section(explorer)} .audio-mp4-bytes rect').length === 4`, 'D3 byte layout shows the four payloads in the selected chunk')
  await enter(`${section(trace)} .audio-trace-controls button:nth-child(2)`)
  await check(`${readout('stco')} && ${readout('978 B')}`, 'keyboard step resolves byte offset from preceding sample sizes')
  await enter(`${section(trace)} .audio-trace-controls button:nth-child(2)`)
  await check(`${readout('10,238,976')} && ${readout('≈ 21.3333 ms')}`, 'decode and composition stage shows exact time and duration')
  await enter(`${section(trace)} .audio-trace-controls button:nth-child(2)`)
  await check(`${readout('639872/3')} && ${readout('213480 movie ticks')} && !!document.querySelector('.audio-mp4-timing')`, 'presentation stage shows rational time and the D3 timeline')
  const input = `${section(explorer)} input`
  await setValue(input, '9992')
  await check(`${facts('9,992 / 1,249')} && ${readout('11 90')}`, 'sample 9,992 uses the earlier stereo description')
  await enter(`${section(explorer)} .audio-mp4-buttons button:nth-child(2)`)
  await check(`${facts('9,993 / 1,250')} && ${readout('11 88')}`, 'next sample crosses the stsc boundary and switches configuration')
  await setValue(input, '10009')
  await check(`document.querySelector('${input}').getAttribute('aria-invalid') === 'true' && ${readout('Select a valid sample number')}`, 'out-of-range sample is reported before demuxing')
  const select = `${section(explorer)} select`
  await evaluate(`document.querySelector('${select}').focus()`)
  await press('ArrowDown', 'ArrowDown', 40)
  await check(`${facts('8 / 1')} && ${readout('dOps')} && ${readout('312 pre-skip')}`, 'Opus selection restores its published dOps data')
  await evaluate(`document.querySelector('${section(trace)} input[type="radio"]').focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${readout('start submitting at sample 6')} && ${readout('roll group requests 2 earlier packets')}`, 'keyboard seek to Opus sample 8 starts submission at sample 6')
  await enter(`${section(trace)} .audio-trace-controls button:nth-child(3)`)
  await check(`${readout('Chunk and description')} && document.querySelector('${section(trace)} input[type="radio"]').checked`, 'reset returns to sequential mode and the first stage')
  await selectTrack(2)
  await check(facts('3 / 2'), 'switching to compact tables restores sample 3')
  const previousSample = `${section(explorer)} .audio-mp4-buttons button:first-child`
  await evaluate(`document.querySelector('${previousSample}').click()`)
  await check(facts('2 / 1'), 'previous sample selects sample 2 from the first chunk')
  await check(`${facts('[9,007,199,254,741,311, 9,007,199,254,741,602)')} && ${facts('1,024 / 976 media ticks')}`, 'compact sizes and signed ctts preserve co64 addresses above 2^53')
  await selectTrack(3)
  await check(`${facts('481 / 2')} && ${facts('[8,192, 8,196) · 4 B')}`, 'common-size PCM example changes the addressing rule')
  await setValue('#audio-reference-search', 'co64')
  await check(`!!document.querySelector('.audio-search-results a[href$="#mp4-timing-and-indexes"]')`, 'global audio search indexes co64')
  await enter('.audio-search-results a[href$="#mp4-timing-and-indexes"]')
  await check(focused('#mp4-timing-and-indexes'), 'search deep link focuses the MP4 timing section')
  await evaluate('history.back()')
  await check(focused(explorer), 'history returns to the sample table explorer')
  await enter('.audio-chapter-links a[href$="#practice"][href*="audio-inside-iso-bmff-and-mp4"]')
  await check(focused('#practice'), 'chapter navigation focuses the exercise')
  await enter(`${section('#practice')} summary`)
  await check(`document.querySelector('${section('#practice')} details').open`, 'exercise can be revealed by keyboard')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check(`document.documentElement.scrollWidth <= 391 && document.querySelector('.audio-mp4-bytes').getBoundingClientRect().width < 390`, '390 px layout fits diagrams and exact offsets with reduced motion')
  assert.deepEqual(runtimeErrors.map(({ exception, text }) => exception?.description?.split('\n')[0] ?? text), [])
} catch (error) {
  console.error(await evaluate(`({
    input: document.querySelector('${section(explorer)} input')?.value,
    facts: document.querySelector('.audio-mp4-facts')?.textContent,
    active: document.activeElement?.outerHTML.slice(0, 160)
  })`))
  throw error
} finally {
  close()
}
