import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5200'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const route = '#/audio/performance-and-systems-engineering'
const latency = '[aria-label="Latency budget"]'
const memory = '[aria-label="PCM memory and throughput"]'
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

async function choose(name, value) {
  await evaluate(`(() => {
    const menu = document.querySelector('select[name=${name}]')
    menu.value = ${JSON.stringify(value)}
    menu.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

async function input(name, value) {
  await evaluate(`(() => {
    const control = document.querySelector('input[name=${name}]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(control, ${JSON.stringify(value)})
    control.dispatchEvent(new Event('input', { bubbles: true }))
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${app}/${route}#latency-budget` })
  await check('document.activeElement.id === "latency-budget"', 'direct latency link has heading focus')
  await check(contains(latency, 'First block 73 ms end to end in either schedule · Source period 10 ms'), 'defaults add the nine stage contributions')
  await check(contains(latency, '13.7 blocks/s serialized, 100 blocks/s overlapped'), 'independent workers change steady throughput')
  await choose('latencyBlock', '2')
  await check(contains(latency, '199 ms serialized, 73 ms overlapped'), 'third block waits in the serialized path')
  await input('processingUs', '15000')
  await check(contains(latency, 'First block 84 ms'), 'raising processing changes first-block latency')
  await check(contains(latency, '66.67 blocks/s overlapped'), 'processing over source cadence limits throughput')
  await check(contains(`${latency} tr[data-highlight="true"]`, '0 / 10 ms'), 'overlap inspector shows worker wait')
  await choose('latencyStage', '1')
  await check(contains(`${latency} tr[data-highlight="true"]`, 'Frames10 ms'), 'stage selection highlights accumulation')
  await enter(`${latency} button`)
  await choose('latencyRate', '44100')
  await choose('latencyFrames', '128')
  await check(contains(latency, 'Source period 2.902 ms'), '44.1 kHz frame conversion rounds for display')
  await enter('section[aria-labelledby="latency-budget"] details summary')
  await check('document.querySelector(\'section[aria-labelledby="latency-budget"] details\').open', 'keyboard reveals the bottleneck exercise')

  await evaluate('location.hash = "/audio/performance-and-systems-engineering#pcm-throughput"')
  await check('document.activeElement.id === "pcm-throughput"', 'throughput section anchor has heading focus')
  await choose('throughputPreset', 'dense')
  await check(contains(memory, '64 bytes/frame · 192,000 whole frames per stage and stream'), 'high-density configuration drives storage metrics')
  await check(contains(memory, '2,359,296,000 bytes total resident'), 'resident bytes match the high-density fixture')
  await check(contains(memory, '2,359,296,000 B/s · 2359.296 MB/s'), 'modeled aggregate traffic exposes decimal units')
  await choose('throughputPreset', 'surround')
  await check(contains(memory, '32 bytes/frame'), '24 valid bits in 32-bit storage use four bytes per channel')
  await choose('throughputFormat', 's24')
  await check(contains(memory, '24 bytes/frame'), 'packed 24-bit words shrink storage')
  await input('streams', '0')
  await check(contains(memory, 'Streams must be an integer'), 'invalid workload gets an inline validation message')
  await input('streams', '2')
  await check(contains(memory, '27,648,000 bytes total resident'), 'valid stream count restores the exact result')

  await evaluate(`(() => {
    const bar = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(bar, 'producer callback')
    bar.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await enter('.audio-search-results a[href$="#realtime-audio-scheduling"]')
  await check('document.activeElement.id === "realtime-audio-scheduling"', 'reference search reaches the scheduling section')
  await enter('section[aria-labelledby="realtime-audio-scheduling"] a[href$="#device-ring-buffer"]')
  await check('document.activeElement.id === "device-ring-buffer"', 'related ring simulator receives keyboard navigation')
  await evaluate('history.back()')
  await check('document.activeElement.id === "realtime-audio-scheduling"', 'history restores the performance chapter anchor')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px layout avoids page overflow')
  await check('[...document.querySelectorAll(".audio-performance-scroll")].every(panel => panel.scrollWidth > panel.clientWidth)', 'D3 charts scroll within keyboard-focusable regions on mobile')
  await evaluate('document.querySelector(\'select[name="throughputPreset"]\').focus()')
  await press('End', 'End', 35)
  await check(contains(memory, '2,359,296,000 bytes total resident'), 'workload presets remain keyboard-operable on mobile')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
