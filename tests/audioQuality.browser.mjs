import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5200'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const route = '#/audio/audio-quality-and-measurement'
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

async function key(name, key, code) {
  await evaluate(`document.querySelector('[name="${name}"]').focus()`)
  await press(key, key, code)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${app}/${route}#equal-peak-energy` })
  await check('document.activeElement.id === "equal-peak-energy"', 'direct comparison link has heading focus')
  await check(contains('.audio-quality-levels tbody', 'Cosine0.800-1.9380.566-4.949'), 'equal peak cosine energy and level')
  await check(contains('.audio-quality-levels tbody tr:last-child', 'Pulse0.800-1.9380.400-7.959'), 'pulse starts with four active frames')
  await key('activeFrames', 'ArrowRight', 39)
  await check(contains('.audio-quality-levels tbody tr:last-child', '0.447'), 'keyboard increases active pulse energy')
  await key('energyFrame', 'End', 35)
  await check(contains('.audio-quality-levels tbody tr:last-child', 'Pulse0.000'), 'selection updates numerical frame inspector')
  await enter('section[aria-labelledby="equal-peak-energy"] details summary')
  await check('document.querySelector(\'section[aria-labelledby="equal-peak-energy"] details\').open', 'predict-before-reveal is keyboard-operable')

  await evaluate('location.hash = "/audio/audio-quality-and-measurement#clipping-headroom"')
  await check('document.activeElement.id === "clipping-headroom"', 'headroom section anchor has heading focus')
  const lab = '[aria-label="Clipping and headroom simulator"]'
  await check(contains(lab, 'Sample peak -1.938 dBFS · Sample headroom 1.938 dB'), 'fixture sample peak is below full scale')
  await check(contains(lab, 'Simplified 4× fixture peak 1.072 dB re 1 · 0 of 12'), 'oversampled fixture exceeds full scale before any integer samples saturate')
  await key('secondMix', 'End', 35)
  await check(contains(lab, 'Rounded code 52,429 · Saturated 32,767 · Wrapped -13,107'), 'in-phase summation demonstrates saturation and overflow')
  await key('clippingFrame', 'ArrowRight', 39)
  await check(contains(lab, 'Rounded code -52,429 · Saturated -32,768 · Wrapped 13,107'), 'negative integer endpoint and wrap polarity are visible')
  await key('outputBits', 'End', 35)
  await check(contains(lab, 'Saturated -8,388,608'), '24-bit output uses different integer bounds')
  await enter(`${lab} button`)
  await check(contains(lab, '0 of 12 integer samples saturated'), 'reset restores default fixture')
  await key('busGain', 'End', 35)
  await check(contains(lab, '12 of 12 integer samples saturated'), 'gain control drives float values into the saturation region')

  await evaluate(`(() => {
    const bar = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(bar, 'LUFS LRA')
    bar.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await enter('.audio-search-results a[href$="#programme-loudness"]')
  await check('document.activeElement.id === "programme-loudness"', 'search resolves loudness terminology')
  await check('document.querySelectorAll(\'section[aria-labelledby="programme-loudness"] a[href*="itu.int"]\').length === 2', 'primary ITU sources are available beside the standards claims')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391 && document.querySelectorAll(".audio-dsp-plot").length === 3', 'D3 plots and controls fit 390 px with reduced motion')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
