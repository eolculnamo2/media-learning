import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5190'
const page = await connectAudioBrowser()
const { send, evaluate, check, enter, runtimeErrors } = page
const route = '/audio/audio-timing-and-timestamps'
const table = 'section[aria-labelledby="rational-calculator"] table'
const trace = 'section[aria-labelledby="timestamp-accumulation"]'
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
  await send('Page.navigate', { url: `${app}/#${route}#rational-calculator` })
  await check('document.activeElement.id === "rational-calculator"', 'calculator deep link focuses its heading')
  await check(`${contains(table, '90 kHz tick-1920')} && ${contains(table, 'ms-64/3')}`, 'signed PCM input converts exactly to 90 kHz and rational milliseconds')
  const calculator = 'section[aria-labelledby="rational-calculator"]'
  await update(`${calculator} label:nth-child(4) input`, '0')
  await check(`!document.querySelector(${JSON.stringify(table)}) && ${contains(calculator, 'positive')}`, 'zero timescale reports validation and suppresses results')
  await update(`${calculator} label:nth-child(4) input`, '44100')
  await update(`${calculator} label:first-child input`, '-1')
  await update(`${calculator} label:last-child select`, 'floor')
  await check(contains(table, '90 kHz tick-15/8−1.875-2-1/8'), 'floor rounding shows signed tick error')
  await enter(`${calculator} summary`)
  await check(`document.querySelector('${calculator} details').open`, 'prediction is keyboard-operable')
  await check(contains(trace, '-56250'), 'per-step rounding accumulates −56.25 ms at one hour')
  await update(`${trace} label:nth-child(4) select`, '604800')
  await check(`${contains(trace, '-9450000')} && ${contains(trace, '28350000')}`, 'seven-day horizon shows exact frame and error totals')
  await update('#audio-reference-search', 'remainder carry')
  await enter('.audio-search-results a[href$="#timestamp-accumulation"]')
  await check('document.activeElement.id === "timestamp-accumulation"', 'reference search focuses accumulation')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px reduced-motion layout fits scrollable tables and plots')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
