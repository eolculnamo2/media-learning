import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5195'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const chapter = '#/audio/audio-decoding-and-playback'
const lab = '.audio-playback-lab'
const slider = `${lab} input[type=range]`
const readout = `${lab} .audio-playback-readout`
const current = `${lab} .audio-playback-current`
const controls = `${lab} [aria-label="Callback trace controls"]`
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

async function choose(name, value) {
  await evaluate(`(() => {
    const menu = document.querySelector('select[name=${name}]')
    menu.value = ${JSON.stringify(value)}
    menu.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/${chapter}#device-ring-buffer` })
  await check('document.activeElement.id === "device-ring-buffer"', 'direct chapter link focuses ring section')
  await check(`${contains(readout, '480 of 960 frames · 10.000 ms')} && ${contains(readout, 'Read slot 0 · write slot 480')}`, 'initial fill exposes occupancy, latency and cursor locations')
  await enter(`${controls} button:nth-child(2)`)
  await check(`${contains(current, 'Callback 1 of 13 · 10.000 ms')} && ${contains(readout, '960 of 960 frames')}`, 'keyboard callback step and producer-before-device tie break')
  await check(`${contains(readout, 'Read slot 0 · write slot 0')} && ${contains(readout, 'played 480 · zeros 0 frames')}`, 'full capacity and equal modulo cursors are visible')
  await enter(`${controls} button:nth-child(1)`)
  await check(contains(current, 'Initial fill'), 'previous returns to the initial state')
  await choose('speed', '300')
  await enter(`${controls} button:nth-child(4)`)
  await check(`Number(document.querySelector('${slider}').value) > 0`, 'auto-step runs at the selected speed')
  await enter(`${controls} button:nth-child(4)`)
  const paused = await evaluate(`document.querySelector('${slider}').value`)
  await new Promise(resolve => setTimeout(resolve, 375))
  assert.equal(await evaluate(`document.querySelector('${slider}').value`), paused)
  await enter(`${controls} button:nth-child(3)`)
  await check(contains(current, 'Initial fill'), 'pause freezes stepping and reset restores initial fill')

  await choose('capacity', '720')
  await choose('producerJitterUs', '1500')
  await enter(`${controls} button:nth-child(2)`)
  await check(`${contains(readout, 'played 360 · zeros 120 frames')} && ${contains(lab + ' tbody', 'No producer attempt')}`, 'jitter causes a measurable partial read at the first deadline')
  await enter(`${controls} button:nth-child(2)`)
  await check(`${contains(readout, 'Read slots [360, 720) + [0, 120)')} && ${contains(readout, '240 dropped frames, 120 underrun frames')}`, 'wraparound and overrun evidence are visible on recovery')
  await check(`${contains(lab + ' tbody', '11.500')} && ${contains(lab + ' tbody', '18.500')}`, 'attempt inspector shows two separate jittered writes')
  await check(`document.querySelectorAll('${lab} .audio-playback-history circle.fault').length > 0 && document.querySelectorAll('${lab} .audio-playback-history circle.encoded').length > 0`, 'occupancy chart distinguishes underrun and pressure marks')
  await choose('overflow', 'backpressure')
  await evaluate(`document.querySelector('${slider}').focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(contains(readout, 'deferred suffix 240 frames'), 'keyboard slider exposes retained suffix under backpressure')
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${contains(lab + ' tbody', '2 (retry)')} && ${contains(readout, '0 dropped frames')}`, 'same producer block is retried without loss')
  await choose('underrun', 'wait-for-full')
  await enter(`${controls} button:nth-child(2)`)
  await check(`${contains(readout, 'played 0 · zeros 480 frames')} && ${contains(readout, 'held 360')}`, 'wait policy preserves the queued program through a shortage')
  await evaluate(`document.querySelector('${slider}').focus()`)
  await press('End', 'End', 35)
  await check(`${contains(current, 'Ring drained at end of stream')} && ${contains(readout, '0 underrun frames · 120 final padding frames')}`, 'end of stream drains partial program and separates tail padding')
  await choose('devicePpm', '100000')
  await choose('producerPpm', '-250000')
  await choose('callbackFrames', '240')
  await enter(`${controls} button:nth-child(2)`)
  await check(`${contains(lab + ' .audio-playback-rate', '52,800 Hz · callback interval 4.545 ms')} && ${contains(current, '4.546 ms')}`, 'independent speed and quantum controls change rounded device deadlines')
  await enter('section[aria-labelledby="device-ring-buffer"] > details summary')
  await check('document.querySelector(\'section[aria-labelledby="device-ring-buffer"] > details\').open', 'keyboard reveals prediction exercise')

  await evaluate(`(() => {
    const bar = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(bar, 'decoder flush')
    bar.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await enter('.audio-search-results a[href$="#playback-drain-seek"]')
  await check('document.activeElement.id === "playback-drain-seek"', 'search focuses the decoder reset and drain section')
  await send('Runtime.evaluate', { expression: 'history.back()' })
  await check('document.activeElement.id === "device-ring-buffer"', 'history restores the lab anchor and heading focus')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check(`document.documentElement.scrollWidth <= 391 && document.querySelector('${controls} button:nth-child(4)').disabled`, '390 px layout has no page overflow and respects reduced motion')
  await check(`[...document.querySelectorAll('${lab} figure .audio-timeline-scroll')].every(panel => panel.scrollWidth > panel.clientWidth)`, 'mobile charts scroll within their labeled keyboard regions')
  await enter(`${controls} button:nth-child(2)`)
  await check(contains(current, 'Callback 2'), 'manual stepping remains available with reduced motion')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
