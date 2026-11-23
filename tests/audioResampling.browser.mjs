import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const page = await connectAudioBrowser()
const { send, evaluate, check, enter, press, runtimeErrors } = page
const app = process.env.APP_URL ?? 'http://127.0.0.1:5193'
const route = '/audio/resampling-and-clock-drift'
const comparison = '#resampling-comparison-readout'
const state = '#resampling-state-readout'
const clock = '#resampling-clock-readout'
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

async function update(selector, value) {
  await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    const isSelect = element instanceof HTMLSelectElement
    Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(element, ${JSON.stringify(value)})
    element.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }))
  })()`)
}

async function key(selector, key, code, keyCode) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`)
  await press(key, code, keyCode)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#${route}#resampling-comparison` })
  await check('document.activeElement.id === "resampling-comparison"', 'deep link focuses the comparison heading')
  await check(`${contains(comparison, 'ratio 1/3')} && ${contains(comparison, 'fold to 4 kHz')}`, 'default conversion predicts the 4 kHz alias')
  await check(`document.querySelector("#resampling-errors tbody tr:nth-child(2) td:last-child").textContent === "3.500e-1" &&
    Number(document.querySelector("#resampling-errors tbody tr:last-child td:last-child").textContent) < .0002 &&
    document.querySelectorAll('section[aria-labelledby="resampling-comparison"] svg').length === 3`, 'measured alias and all three D3 plots appear')
  await update('#resampling-rate', '44100')
  await key('#resampling-output-frame', 'ArrowRight', 'ArrowRight', 39)
  await check(`${contains(comparison, 'ratio 147/160')} && ${contains(comparison, 'Output frame 4')} &&
    ${contains(comparison, 'position 4.3537')} && !${contains('#resampling-errors', 'Alias peak')}`, 'keyboard inspection follows the fractional phase at 44.1 kHz')
  await enter('section[aria-labelledby="resampling-comparison"] summary')
  await check('document.querySelector("section[aria-labelledby=resampling-comparison] details").open', 'predict-before-reveal opens with the keyboard')

  await check(`${contains(state, 'Received 5 input frames. Emitted 0')} && ${contains(state, 'Pending within the received duration: 4 frames')}`, 'filter buffers the first input block')
  await key('#resampling-operation', 'ArrowRight', 'ArrowRight', 39)
  await check(`${contains(state, 'Emitted 3 this operation, 3 total')} && ${contains(state, 'Next input position 4 + 1/2')} &&
    ${contains(state, 'Retained 4 history frames and 6 frames')} && document.querySelectorAll('svg [data-buffer-status="history"]').length === 4`, 'second block preserves history and the half-frame cursor')
  await key('#resampling-operation', 'End', 'End', 35)
  await check(`${contains(state, 'Emitted 4 this operation, 20 total')} && ${contains(state, 'Drained and released all input')}`, 'flush emits the four delayed outputs once')
  await update('#resampling-block-size', '8')
  await key('#resampling-operation', 'End', 'End', 35)
  await check(contains(state, '20 total'), 'different input partitions retain the same final count')
  await update('#resampling-state-method', 'linear')
  await check(`${contains(state, '8 input frames. Emitted 5')} && ${contains(state, 'Pending within the received duration: 1 frame.')}`, 'linear interpolation waits only for its next adjacent sample')
  await enter('section[aria-labelledby="resampler-state"] button')
  await check(contains(state, 'Before input. Received 0'), 'state trace resets to an empty input')

  await update('#audio-reference-search', 'asrc occupancy')
  await enter('.audio-search-results a[href$="#clock-drift-correction"]')
  await check('document.activeElement.id === "clock-drift-correction"', 'search finds the ASRC lab and focuses its heading')
  await check(`${contains(clock, '432.000 nominal frames (9.000 ms)')} && ${contains(clock, 'Queue 278/480')} &&
    ${contains(clock, '(152 ppm)')} && ${contains(clock, 'Fixed ratio totals at this time: underrun 0, overrun 192')}`, 'positive mismatch steers the queue clear of overrun')
  await key('#resampling-correction', ' ', 'Space', 32)
  await check(`${contains(clock, 'Queue 480/480')} && ${contains(clock, 'Overrun 1 this tick and 192 total')}`, 'disabling correction fills the queue and drops excess input')
  await update('#resampling-source-ppm', '-150')
  await check(`${contains(clock, '-432.000 nominal frames (-9.000 ms)')} && ${contains(clock, 'Queue 0/480')} &&
    ${contains(clock, 'Underrun 0 this tick and 192 total')}`, 'negative mismatch empties the queue')
  await update('#resampling-sink-ppm', '-150')
  await check(`${contains(clock, '0.000 nominal frames (0.000 ms)')} && ${contains(clock, 'Queue 240/480')}`, 'matching the two rates eliminates relative drift')
  await key('#resampling-clock-step', 'Home', 'Home', 36)
  await check(`${contains(clock, 'At 0.0 s')} && ${contains(clock, '0 arrived, 0 sink frames requested')}`, 'keyboard selects the prefilled initial queue')
  await enter('section[aria-labelledby="clock-drift-correction"] button')
  await check(`${contains(clock, 'At 60.0 s')} && ${contains(clock, '(152 ppm)')}`, 'reset restores the initial correction scenario')

  await enter('section[aria-labelledby="resampling-ratios"] a[href$="#resampling-ratio"]')
  await check('document.activeElement.id === "resampling-ratio"', 'ratio calculator cross-link reaches its registered anchor')
  await send('Page.navigate', { url: `${app}/#${route}#resampler-state` })
  await check('document.activeElement.id === "resampler-state"', 'state lab supports direct links')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391 && [...document.querySelectorAll(".audio-dsp-lab svg")].every(svg => svg.getBoundingClientRect().width <= 390)', '390 px reduced-motion layout contains every plot')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
