// Run a Vite server and headless Chrome as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/physics-of-sound'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const section = (id) => `section[aria-labelledby=${id}]`
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (id) => `document.activeElement?.id === '${id}'`
const readout = (id) => `${element(`${section(id)} output`)}?.textContent`
const select = (selector, value) => evaluate(`(() => {
  const control = ${element(selector)}
  control.value = ${JSON.stringify(value)}
  control.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
const focus = (selector) => evaluate(`${element(selector)}.focus()`)
const play = (id) => enter(`${section(id)} .audio-sound-preview button:first-child`)
const previewStatus = (id) => `${element(`${section(id)} .audio-sound-preview [role=status]`)}?.textContent`
let preload

const observeNativeAudio = `(() => {
  const NativeAudioContext = window.AudioContext
  window.previewContexts = []
  window.AudioContext = class extends NativeAudioContext {
    constructor() {
      super()
      window.previewContexts.push({ context: this, outputs: [] })
    }
    createBufferSource() {
      const output = super.createBufferSource()
      const tracked = { started: false, disconnected: false }
      window.previewContexts.at(-1).outputs.push(tracked)
      const start = output.start.bind(output)
      const disconnect = output.disconnect.bind(output)
      output.start = (...args) => {
        start(...args)
        tracked.started = true
        tracked.buffer = output.buffer
      }
      output.disconnect = (...args) => {
        disconnect(...args)
        tracked.disconnected = true
      }
      return output
    }
  }
})()`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  preload = await send('Page.addScriptToEvaluateOnNewDocument', { source: observeNativeAudio })
  await send('Page.navigate', { url: `${app}/#${route}#waveform` })
  await check(`${active('waveform')} && ${element('.audio-sound-trace')}?.getAttribute('d')?.startsWith('M')`, 'direct waveform deep link focuses the heading and loads its plot')
  await check(`${element('#waveform + p + dl')}.textContent.includes('0.686 m') && ${readout('waveform')}.includes('Spacing 2 ms') && previewContexts.length === 0`,
    'default period and wavelength agree with the worked example and playback is idle')
  await focus(`${section('waveform')} input[aria-label="Frequency"]`)
  await press('End', 'End', 35)
  await select(`${section('waveform')} select`, 'Positive peaks')
  await check(`${readout('waveform')}.includes('Positive peaks at 0.25 and 1.25 ms. Spacing 1 ms')`, 'keyboard frequency and the positive peak selector update the markers')
  await focus(`${section('waveform')} input[aria-label="Initial phase"]`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${readout('waveform')}.includes('Positive peaks at 0.236 and 1.236 ms')`, 'phase moves the peaks in the time plot')
  await select(`${section('waveform')} select`, 'Zero crossings')
  await check(`${readout('waveform')}.includes('Spacing 0.5 ms')`, 'adjacent zero crossings are separated by half a period')
  await focus(`${section('waveform')} input[aria-label="Peak pressure"]`)
  await press('Home', 'Home', 36)
  await check(`${readout('waveform')}.includes('no isolated peaks') && !document.querySelector('.audio-sound-markers')`, 'zero pressure removes isolated waveform markers')
  await press('End', 'End', 35)

  const mix = `${section('superposition')} select`
  await check(`${readout('superposition')}.includes('Resultant peak 2 Pa')`, 'constructive preset adds both pressures')
  await select(mix, 'Destructive')
  await check(`${readout('superposition')}.includes('Resultant peak 0.5 Pa')`, 'destructive preset leaves the unmatched pressure')
  await select(mix, 'Phase cancellation')
  await check(`${readout('superposition')}.includes('Resultant peak 0 Pa')`, 'equal opposing tones cancel')
  await focus(`${section('superposition')} input[aria-label="Tone B initial phase"]`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${readout('superposition')}.includes('Resultant peak 0.087 Pa') && ${element(mix)}.value === ''`, 'editing phase leaves the preset and shows the cancellation residual')
  await select(mix, 'Two frequencies')
  await check(`${readout('superposition')}.includes('0.791 Pa RMS')`, 'distinct tones report their combined RMS over whole cycles')

  const shape = `${section('harmonics')} select:first-of-type`
  const harmonic = `${section('harmonics')} label:last-child select`
  await focus(harmonic)
  await press('ArrowUp', 'ArrowUp', 38)
  await check(`${readout('harmonics')}.includes('Harmonic 2 · 500 Hz · 0 Pa peak. Absent') && document.querySelectorAll('.audio-sound-harmonic')[1].dataset.selected === 'true'`,
    'keyboard inspection links an absent square harmonic across both views')
  await select(shape, 'Sawtooth')
  await check(`${readout('harmonics')}.includes('Sine coefficient -0.31831 Pa (180° phase)')`, 'the selected sawtooth harmonic appears with the configured phase')
  await evaluate(`document.querySelectorAll('.audio-sound-harmonic')[2].dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
  await select(shape, 'Triangle')
  await check(`${element(harmonic)}.value === '3' && ${readout('harmonics')}.includes('Harmonic 3 · 750 Hz · 0.09006 Pa peak')`,
    'selecting a spectrum stem updates the time trace and the inspector')
  await focus(`${section('harmonics')} input[aria-label="Highest harmonic"]`)
  await press('Home', 'Home', 36)
  await check(`${element(harmonic)}.value === '1' && document.querySelectorAll('.audio-sound-harmonic').length === 1`, 'lowering the upper harmonic clamps selection')

  await play('waveform')
  await check(`${previewStatus('waveform')} === 'Playing waveform preview.' && previewContexts[0].context.state === 'running' &&
    previewContexts[0].outputs[0].started && previewContexts[0].outputs[0].buffer.duration === 2 &&
    Math.abs(previewContexts[0].outputs[0].buffer.getChannelData(0)[1010]) > 0.005`, 'keyboard Play starts a native two-second Web Audio buffer with nonzero audio')
  await enter('[aria-label="Stop waveform preview"]')
  await check(`${previewStatus('waveform')} === 'Preview stopped.' && previewContexts[0].context.state === 'closed' && previewContexts[0].outputs[0].disconnected`,
    'Stop disconnects the source and closes the audio context')
  await play('superposition')
  await check(`${previewStatus('superposition')} === 'Playing mix preview.'`, 'the mix preview starts after Stop')
  await play('harmonics')
  await check(`${previewStatus('harmonics')} === 'Playing harmonics preview.' && previewContexts[1].context.state === 'closed'`,
    'a new preview closes the previous context')
  await check(`${previewStatus('harmonics')} === 'Preview finished.' && previewContexts[2].context.state === 'closed'`, 'natural playback completion closes the context')

  await play('waveform')
  await check(`previewContexts[3]?.outputs[0]?.started`, 'preview starts before navigating away')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'Digital Audio and PCM' && previewContexts[3].context.state === 'closed' && previewContexts[3].outputs[0].disconnected`,
    'leaving the chapter closes the active context and focuses the previous chapter')
  await focus('#audio-reference-search')
  await send('Input.insertText', { text: 'sawtooth' })
  await check(`${element('.audio-search-results a')}?.textContent === 'Fundamentals, harmonics, and timbre'`, 'reference search finds the chapter by a harmonic keyword')
  await enter('.audio-search-results a')
  await check(active('harmonics'), 'search opens the harmonics anchor and focuses its heading')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#harmonics` })
  await check(`${active('harmonics')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('.audio-sound-harmonics .audio-sound-plot-wrap')].every((plot) => plot.scrollWidth > plot.clientWidth)`,
    '390 px width confines overflow to the chart regions with reduced motion enabled')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(active('practice'), 'mobile navigation reaches the practice anchor')
  await enter(`${section('practice')} summary`)
  await check(`${element(`${section('practice')} details`)}.open`, 'keyboard opens the exercise answer')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    if (preload) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preload.identifier })
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
