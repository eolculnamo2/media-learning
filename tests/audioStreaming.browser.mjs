import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5190'
const page = await connectAudioBrowser()
const { send, evaluate, check, enter, press, runtimeErrors } = page
const alignment = 'section[aria-labelledby="segment-alignment"]'
const switching = 'section[aria-labelledby="audio-representation-switch"]'
const contains = (selector, value) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(value)})`

async function update(selector, value) {
  await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    const isSelect = element instanceof HTMLSelectElement
    Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(element, ${JSON.stringify(value)})
    element.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }))
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#/audio/audio-streaming-with-dash-and-hls#segment-alignment` })
  await check('document.activeElement.id === "segment-alignment"', 'deep link focuses alignment')
  await check(contains(alignment, '<S t="0" d="96256"/>'), 'DASH duration uses exact AAC samples')
  await check(contains(alignment, '#EXTINF:2.005333,'), 'HLS duration formats the same segment')
  await update(`${alignment} label:first-child select`, 'floor')
  await check(contains(alignment, '<S t="0" d="95232"/>'), 'fixed 93-unit strategy affects manifest and media durations')
  await update(`${alignment} label:first-child select`, 'cumulative')
  await update(`${alignment} input[type=number]`, '5')
  await check(contains(alignment, '<S t="384000" d="96256"/>'), 'segment 5 begins after exactly 375 units')
  await evaluate(`document.querySelector('${alignment} input[type=checkbox]').focus()`)
  await press(' ', 'Space', 32)
  await check(`${contains(alignment, '#EXT-X-DISCONTINUITY')} && ${contains(alignment, '0 + 384000 ticks')}`, 'keyboard discontinuity resets tfdt while preserving mapped presentation')
  await update(`${switching} select`, 'codec')
  await check(contains(`${switching} output`, 'discarded 80 ms'), 'Opus switch prepares modeled preroll')
  await evaluate(`document.querySelector('${switching} input[type=checkbox]').focus()`)
  await press(' ', 'Space', 32)
  await check(contains(`${switching} output`, 'Overlap'), 'omitting preroll discard shows an overlap')
  await enter(`${switching} button`)
  await check(contains(switching, 'audio/mp4; codecs="opus"'), 'native MSE probe identifies queried MIME and codec')
  await update('#audio-reference-search', 'live edge')
  await enter('.audio-search-results a[href$="#audio-live-edge"]')
  await check('document.activeElement.id === "audio-live-edge"', 'search focuses live edge explanation')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px reduced-motion layout fits chapter')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
