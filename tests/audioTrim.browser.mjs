import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const page = await connectAudioBrowser()
const { send, evaluate, check, enter, press, runtimeErrors } = page
const app = process.env.APP_URL ?? 'http://127.0.0.1:5192'
const route = '/audio/encoder-delay-priming-and-padding'
const unitReadout = '#trim-unit-readout'
const joinReadout = '#trim-join-readout'
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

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
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#${route}#priming-padding-simulator` })
  await check('document.activeElement.id === "priming-padding-simulator"', 'direct simulator link focuses heading')
  await check(`${contains(unitReadout, '8 coded units produce 8192 decoded frames')} && ${contains(unitReadout, 'Discard 2112 at the front and 691 at the end')}`, 'Apple example reports full coded count and both trim edges')
  await update('#trim-example', 'opus')
  await check(`${contains(unitReadout, 'Discard 312 at the front and 888 at the end')} && ${contains(unitReadout, '3600 frames or 75 ms')}`, 'Opus preset matches recorded fixture timing')
  await update('#trim-example', 'mp4')
  await check(`${contains(unitReadout, 'Discard 1024 at the front and 256 at the end')} && ${contains(unitReadout, '3840 frames or 80 ms')}`, 'AAC in M4A preset matches recorded fixture timing')
  await evaluate('document.querySelector("#trim-unit-selection").focus()')
  await press('ArrowUp', 'ArrowUp', 38)
  await check(`${contains(unitReadout, 'Unit 2 decodes to [1024, 2048)')} && ${contains(unitReadout, 'contributes [0, 1024)')}`, 'keyboard unit selection shows its rebased presentation interval')
  await evaluate('document.querySelector("#trim-unit-detail").focus()')
  await press(' ', 'Space', 32)
  await check('document.querySelector("#trim-unit-detail").checked && !!document.querySelector("svg .encoded.selected")', 'keyboard zoom keeps the selected unit in the plot')
  await update('#trim-unit', '0')
  await check(`${contains('[role=alert]', 'at least 1 frame')} && !document.querySelector('${unitReadout}')`, 'invalid unit size suppresses stale output')
  await update('#trim-unit', '1024')
  await update('#trim-input', '1024')
  await check(contains(unitReadout, 'Discard 1024 at the front and 0 at the end'), 'exact boundary needs no padding')
  await update('#trim-input', '0')
  await update('#trim-priming', '0')
  await check(`${contains(unitReadout, '0 coded units produce 0 decoded frames')} && document.querySelector('#trim-unit-selection').disabled`, 'empty input with no lead produces zero units')
  await update('#trim-unit', '1')
  await update('#trim-input', '9999999')
  await check(`${contains(unitReadout, '9999999 coded units')} && document.querySelectorAll('.unit-boundary').length <= 6`, 'the plot bounds its geometry for multi-million-unit timelines')
  await enter('section[aria-labelledby="priming-padding-simulator"] summary')
  await check('document.querySelector("section[aria-labelledby=priming-padding-simulator] details").open', 'keyboard access to the prediction reveal')

  await update('#audio-reference-search', 'gapless playback')
  await enter('.audio-search-results a[href$="#gapless-concatenation"]')
  await check('document.activeElement.id === "gapless-concatenation"', 'search opens and focuses the clip join section')
  const totals = 'Array.from(document.querySelectorAll("#trim-policy-totals tbody tr"), row => Array.from(row.cells, cell => cell.textContent).join("|")).join(";")'
  await check(`${totals} === "No trim|9216|2876|1596;Front trim only|7168|828|572;End trim only|8388|2048|1024;Full timeline metadata|6340|0|0"`, 'all four policies report exact playback, extra and join frame totals')
  await evaluate('document.querySelector("input[name=clip-trim-policy]:checked").focus()')
  await press('ArrowRight', 'ArrowRight', 39)
  await check(contains(joinReadout, '572 frames, 143/12 ms'), 'keyboard chooses front-only trim and exposes the remaining join gap')
  await press('ArrowRight', 'ArrowRight', 39)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${contains(joinReadout, 'Full timeline metadata plays 6340 frames')} && ${contains(joinReadout, 'join gap is [2500, 2500)')}`, 'full metadata preserves the combined source count at a contiguous join')
  await update('#trim-clip-a', '0')
  await check(contains('[role=alert]', '1 to 99,999 source frames'), 'invalid clip input is reported')
  await enter('section[aria-labelledby="gapless-concatenation"] button')
  await check(contains(joinReadout, 'No trim plays 9216 frames'), 'reset restores the original files and policy')
  await enter('section[aria-labelledby="gapless-concatenation"] a[href$="#audio-representation-switch"]')
  await check('document.activeElement.id === "audio-representation-switch"', 'streaming cross-link opens its destination')
  await enter('section[aria-labelledby="audio-representation-switch"] a[href$="#gapless-concatenation"]')
  await check('document.activeElement.id === "gapless-concatenation"', 'streaming links back to the trim comparison')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391 && [...document.querySelectorAll(".audio-trim-lab figure .audio-timeline-scroll")].every(el => el.clientWidth < el.scrollWidth && el.tabIndex === 0)', '390 px reduced-motion layout contains keyboard-scrollable plots')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
