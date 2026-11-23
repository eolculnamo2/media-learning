import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5201'
const { send, evaluate, enter, check, runtimeErrors, close } = await connectAudioBrowser()
const route = '#/audio/audio-failure-modes-and-diagnostics'
const bench = '[aria-label="Diagnostic fault bench"]'
const choose = (name, value) => evaluate(`(() => {
  const select = document.querySelector('select[name=${name}]')
  select.value = ${JSON.stringify(value)}
  select.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
const changed = value => `Array.from(document.querySelectorAll(${JSON.stringify(bench + ' tr[data-changed="true"]')})).some(row => row.textContent.includes(${JSON.stringify(value)}))`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${app}/?acceptance=diagnostics-${Date.now()}${route}#audio-fault-bench` })
  await check('document.activeElement.id === "audio-fault-bench"', 'fault bench deep link receives heading focus')
  await check(`!document.querySelector('${bench} tr[data-changed="true"]')`, 'starts in the healthy baseline')
  for (const [id, value] of Object.entries({
    clock: '1 ms / 60 ms',
    missing: '1, 3, 4, 5, 6, 7, 8',
    tick: '#1 → #2: +1',
    endian: '34 12 / 13330',
    stereo: 'R=−0.50 / L=+0.25',
    rate: '44100 Hz / 915.99375 Hz',
    tfdt: '5120 / 4096 ticks (gap)',
    producer: 'Device underrun / dropped frames',
    priming: '8192 / 8024 / 0 frames',
  })) {
    await choose('audioFault', id)
    await check(changed(value), `${id} changes measured evidence`)
  }
  await evaluate('document.querySelector("[name=diagnosticQuiz]").click()')
  await check('document.querySelector("[name=audioFault]").selectedOptions[0].textContent === "Exercise 1"', 'quiz masks the fault name')
  await check('document.querySelector("#diagnostic-answer").hidden', 'cause is concealed before prediction')
  await enter('button[aria-controls="diagnostic-answer"]')
  await check('!document.querySelector("#diagnostic-answer").hidden && document.querySelector("#diagnostic-answer").textContent.includes("100 ppm clock error")', 'keyboard reveals diagnosis and mitigation')
  await enter(`${bench} .audio-engineering-controls button`)
  await check(`!document.querySelector('${bench} tr[data-changed="true"]')`, 'keyboard reset restores baseline')
  await evaluate('location.hash = "/audio/audio-failure-modes-and-diagnostics#audio-troubleshooting-cases"')
  await check('document.activeElement.id === "audio-troubleshooting-cases"', 'encyclopedia deep link receives focus')
  await check('document.querySelectorAll(".audio-engineering-cases details").length === 17', 'all diagnostic cases are available')
  await enter('.audio-engineering-cases details:nth-child(14) summary')
  await check('document.querySelector(".audio-engineering-cases details:nth-child(14)").open', 'case detail opens via keyboard')
  await evaluate('location.hash = "/audio/audio-failure-modes-and-diagnostics#audio-diagnostic-fixtures"')
  await check('document.activeElement.id === "audio-diagnostic-fixtures"', 'fixture evidence deep link receives focus')
  await check('document.querySelector("[aria-label=\\"Recorded output\\"]").textContent.includes("time_base=1/28224000")', 'recorded ADTS timing is displayed')
  await choose('diagnosticFixture', 'trim')
  await check('document.querySelector("[aria-label=\\"Recorded output\\"]").textContent.includes("discard_padding=256")', 'trim fixture shows ending discard')
  await choose('diagnosticFixture', 'fragments')
  await check('document.querySelector("[aria-label=\\"Recorded output\\"]").textContent.includes("dts=5211")', 'fragment fixture shows decode boundary')
  await evaluate(`(() => {
    const search = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'off-by-one tick')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await enter('.audio-search-results a[href$="#audio-fault-bench"]')
  await check('document.activeElement.id === "audio-fault-bench"', 'search finds the fault bench')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px layout bounds charts and command output')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
