import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5196'
const { send, evaluate, check, enter, runtimeErrors, close } = await connectAudioBrowser()
const chapter = '#/audio/browser-audio-and-web-apis'
const section = (id) => `section[aria-labelledby="${id}"]`
const probe = '.audio-browser-probes'
const status = `${probe} [role=status]`
const readout = '.audio-browser-worklet .audio-stage-readout'
const next = '.audio-browser-worklet [aria-label="Trace controls"] button:nth-child(2)'
const contains = (sel, value) => `document.querySelector(${JSON.stringify(sel)})?.textContent.includes(${JSON.stringify(value)})`
const choose = (id, value) => evaluate(`(() => {
  const select = document.querySelector(${JSON.stringify(id)})
  select.value = ${JSON.stringify(value)}
  select.dispatchEvent(new Event('change', { bubbles: true }))
})()`)

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/${chapter}#browser-playback-paths` })
  await check('document.activeElement.id === "browser-playback-paths"', 'deep link focuses heading')
  await enter('.audio-browser-stages button:nth-of-type(2)')
  await check(contains('.audio-browser-architecture .audio-stage-readout', 'parses tracks'), 'native path leaves container parsing in browser')
  await choose('#browser-audio-path', 'mse')
  await enter('.audio-browser-stages button:nth-of-type(2)')
  await check(`${contains('.audio-browser-architecture .audio-stage-readout', 'initialization and media segments')} && !!document.querySelector('.audio-browser-architecture a[href$="/browser-dash-mse"]')`, 'MSE stage shows append responsibilities and its linked walkthrough')
  await choose('#browser-audio-path', 'custom')
  await enter('.audio-browser-stages button:nth-of-type(3)')
  await check(`${contains('.audio-browser-architecture .audio-stage-readout', 'video deadlines')} && !!document.querySelector('.audio-browser-architecture a[href$="/webcodecs#api-pipelines"]')`, 'custom path exposes app scheduling and WebCodecs link')
  await enter(next)
  await check(contains(readout, 'timestamp 1023220 µs · duration 23220 µs'), 'container ticks become integer chunk microseconds')
  await choose('#browser-audio-arrival', 'late')
  for (let step = 0; step < 5; step++) await enter(next)
  await check(`${contains(readout, 'Miss deadline')} && ${contains(readout, '128 underrun frames')}`, 'late PCM misses a quantum')
  await enter(next)
  await check(contains(readout, '1114 / 2048 frames'), 'converted PCM enters the ring')
  await enter(next)
  await check(`${contains(readout, '986 / 2048 frames')} && ${contains(readout, '256 frames · 5.333 ms')}`, 'worklet consumes one quantum and retains clock advancement')
  await enter('.audio-browser-worklet [aria-label="Trace controls"] button:nth-child(3)')
  await check(contains(readout, '1. Demux'), 'trace resets')
  await enter(`${section('webcodecs-to-worklet')} details summary`)
  await check(`document.querySelector('${section('webcodecs-to-worklet')} details').open`, 'keyboard reveals sync exercise')

  await check(contains(status, 'Ready'), 'probes are idle before user activation')
  await evaluate(`(() => {
    const Context = window.AudioContext
    window.testContexts = []
    window.AudioContext = class extends Context {
      constructor(...args) {
        super(...args)
        testContexts.push(this)
      }
    }
  })()`)
  await enter(`${probe} button`)
  await check(contains(status, '22 checks complete'), 'real window completes all capability checks')
  await check(`document.querySelectorAll('${probe} [data-status="supported"]').length > 0 && document.querySelectorAll('${probe} [data-status="unsupported"]').length > 0`, 'registered and unknown codecs exercise positive and negative results')
  await check(`testContexts.length === 3 && testContexts.every(context => context.state === 'closed') && ${contains(probe, '44100 Hz · destination')} && ${contains(probe, '48000 Hz · destination')}`, 'requested graphs report rates and all opened contexts close')
  const observations = await evaluate(`[...document.querySelectorAll('${probe} li')].map(row => [row.querySelector('h3').innerText, row.querySelector('p').innerText])`)
  console.log(JSON.stringify(observations))
  await evaluate(`(() => {
    window.AudioEncoder = undefined
    navigator.mediaCapabilities.decodingInfo = () => Promise.reject(new DOMException('Injected rejection', 'NotSupportedError'))
  })()`)
  await enter(`${probe} button`)
  await check(contains(status, '22 checks complete'), 'probe completes with rejected browser promises')
  await check(`document.querySelectorAll('${probe} [data-status="unavailable"]').length === 3 && document.querySelectorAll('${probe} [data-status="rejected"]').length === 6 && ${contains(probe, 'Injected rejection')}`, 'unavailable APIs and rejected calls remain distinct')
  await check(`testContexts.length === 6 && testContexts.every(context => context.state === 'closed')`, 'failed capability calls do not leak graph contexts')

  await evaluate(`(() => {
    const search = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'capability probe')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await check('!!document.querySelector(".audio-search-results a[href$=\\"#browser-audio-probes\\"]")', 'capability probe appears in search')
  await enter('.audio-search-results a[href$="#browser-audio-probes"]')
  await check('document.activeElement.id === "browser-audio-probes"', 'search restores section focus')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', 'architecture, worklet trace and probe results fit a 390 px layout')

  await evaluate(`(() => {
    const Context = window.AudioContext
    window.testCloseStarted = false
    window.AudioContext = class extends Context {
      async close() {
        testCloseStarted = true
        await new Promise(resolve => { window.testReleaseClose = resolve })
        return super.close()
      }
    }
  })()`)
  await enter(`${probe} button`)
  await check('testCloseStarted', 'real context is closing while checks run')
  await evaluate(`location.hash = '#/audio/audio-decoding-and-playback'`)
  await check('document.querySelector("h1")?.textContent === "Audio Decoding and Playback"', 'navigation unmounts active probes')
  await evaluate('testReleaseClose()')
  await check('testContexts.length === 7 && testContexts.every(context => context.state === "closed")', 'navigation closes the active context and skips unopened contexts')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
