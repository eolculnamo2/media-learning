import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5190'
const page = await connectAudioBrowser()
const { send, evaluate, check, enter, press, runtimeErrors } = page
const grids = 'section[aria-labelledby="audio-video-boundaries"]'
const scheduler = 'section[aria-labelledby="audio-playback-scheduler"]'
const clocks = 'section[aria-labelledby="independent-audio-clocks"]'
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
  await send('Page.navigate', { url: `${app}/#/audio/av-synchronization-and-clock-domains#audio-video-boundaries` })
  await check('document.activeElement.id === "audio-video-boundaries"', 'deep link focuses shared boundaries')
  await check(contains(`${grids} output`, '8008/375 s'), 'default NTSC rate shows exact common recurrence')
  await update(`${grids} label:nth-child(3) select`, '30')
  await check(contains(`${grids} output`, '8/15 s'), 'integer 30 Hz updates common recurrence')
  await update(`${grids} label:nth-child(5) input`, '1')
  await check(contains(`${grids} output`, 'share no exact boundary'), 'offset origin can eliminate exact coincidence')
  await update(`${grids} label:nth-child(5) input`, '0')
  await enter(`${grids} button`)
  await check(contains(`${grids} figcaption`, '-1/10 s'), 'keyboard window control recenters on the shared boundary')
  const readout = '[data-playback-readout]'
  await check(contains(readout, '100 ms'), 'scheduler starts at the first device callback')
  await evaluate(`document.querySelector('${scheduler} input[type=range]').focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(contains(readout, 'device requested 480'), 'keyboard advances one callback with deterministic device consumption')
  await enter(`${scheduler} .audio-timeline-controls button`)
  await check(`${contains(readout, '180 ms')} && ${contains(readout, 'cumulative')}`, 'late-arrivals preset updates queue and deadline evidence')
  await enter(`${scheduler} .audio-trace-controls button:last-child`)
  await check(contains(readout, '0 ms'), 'keyboard reset returns to the first callback')
  await check(contains(`${clocks} output`, '195 ms · 9360 PCM frames'), 'drift and initial offset combine in exact displayed units')
  await update(`${clocks} label:nth-child(2) input`, '-50')
  await check(contains(`${clocks} output`, '−165 ms · -7920 PCM frames'), 'negative drift changes the clock error sign')
  await update('#audio-reference-search', 'oscillator')
  await enter('.audio-search-results a[href$="#independent-audio-clocks"]')
  await check('document.activeElement.id === "independent-audio-clocks"', 'search focuses independent clocks')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px reduced-motion layout fits chapter')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
