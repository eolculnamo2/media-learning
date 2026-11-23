// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const dsp = '/audio/digital-signal-processing'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (anchor) => `document.activeElement?.id === '${anchor}'`
const section = (anchor) => `section[aria-labelledby=${anchor}]`
const output = (label) => `${element(`output[aria-label="${label}"]`)}?.textContent`
const fft = output('FFT geometry')
const bin = output('FFT bin inspection')
const frame = output('Spectrogram frame inspection')
const mdct = output('MDCT geometry')
const reconstruction = output('MDCT reconstruction')
const overlap = output('MDCT overlap sample')

async function change(anchor, label, value) {
  await evaluate(`(() => {
    const field = [...document.querySelectorAll(${JSON.stringify(`${section(anchor)} label`)})]
      .find((label) => label.firstChild.textContent.trim() === ${JSON.stringify(label)})
    const control = field.querySelector('select, input')
    const value = ${JSON.stringify(String(value))}
    if (control instanceof HTMLSelectElement) {
      control.value = value
      control.dispatchEvent(new Event('change', { bubbles: true }))
    } else {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(control, value)
      control.dispatchEvent(new InputEvent('input', { bubbles: true }))
    }
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1350, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${dsp}#fft-lab` })
  await check(`${active('fft-lab')} && ${fft}.includes('Bin spacing 31.25 Hz') &&
    ${bin}.includes('Bin 32 · 1000 Hz · real 96 · imaginary 0 · phase 0° · 0.75 FS peak') &&
    document.querySelectorAll('${section('fft-lab')} svg[role=img]').length === 2`,
  'direct FFT link focuses the heading and the selected cosine has the expected bin, amplitude, and phase')
  await change('fft-lab', 'FFT size', 4)
  await check(`${fft}.includes('Bin spacing 7.813 Hz · window null-to-null main lobe 62.5 Hz') &&
    ${fft}.includes('768 appended zeros') && ${bin}.includes('Bin 128 · 1000 Hz')`,
  'fourfold zero padding keeps the chosen frequency and window width while refining the bin grid')
  await change('fft-lab', 'Analysis window', 'hann')
  await check(`${fft}.includes('main lobe 125 Hz') && ${fft}.includes('coherent gain 0.5') &&
    ${bin}.includes('real 48') && ${bin}.includes('0.75 FS peak')`,
  'Hann doubles the rectangular main-lobe width and amplitude normalization compensates for its gain')
  await change('fft-lab', 'Window length', 512)
  await change('fft-lab', 'Sample rate', 16000)
  await change('fft-lab', 'Primary tone (Hz)', 1125)
  await change('fft-lab', 'Primary amplitude', 0.44)
  await change('fft-lab', 'Frequency bin', 144)
  await check(`${fft}.includes('record 32 ms') && ${bin}.includes('1125 Hz') && ${bin}.includes('0.44 FS peak')`,
  'adjusting rate, window length, tone, and amplitude updates the measurement')
  await evaluate(`${element('.audio-transform-zoom input')}.focus()`)
  await press(' ', 'Space', 32)
  await check(`${element('.audio-transform-zoom input')}.checked &&
    document.querySelectorAll('${section('fft-lab')} .audio-dsp-trace[data-trace=output] line').length === 33`,
  'keyboard enables a detailed spectrum with 33 individual bins')
  await enter(`${section('fft-lab')} summary`)
  await check(`${element(`${section('fft-lab')} details`)}.open`, 'keyboard reveals the zero-padding exercise')

  await change('fft-lab', 'Signal preset', 'sweep')
  await check(`${element('canvas[aria-label^=Spectrogram]')} &&
    (() => {
      const canvas = ${element('canvas[aria-label^=Spectrogram]')}
      const context = canvas.getContext('2d')
      const brightestRow = (column) => {
        const rgba = context.getImageData(column, 0, 1, canvas.height).data
        let row = 0
        for (let n = 1; n < canvas.height; n++) if (rgba[4 * n + 1] > rgba[4 * row + 1]) row = n
        return row
      }
      return brightestRow(0) > brightestRow(canvas.width - 1) + 20
    })()`,
  'the sweep paints a rising frequency ridge into the spectrogram')
  await change('fft-lab', 'Spectrogram hop', 4)
  await enter('.audio-chapter-links a[href$="#spectrogram"]')
  await check(`${active('spectrogram')} && ${frame}.includes('hop 128 samples (8 ms)') &&
    ${frame}.includes('samples 0–511')`, 'spectrogram navigation focuses the heading and reports the quarter-window hop')
  await evaluate(`${element('input[aria-label="Spectrogram time frame"]')}.focus()`)
  await press('End', 'End', 35)
  await check(`${frame}.includes('samples 7680–8191') && ${frame}.includes('center 495.969 ms') &&
    ${element('input[aria-label="FFT time frame"]')}.value === ${element('input[aria-label="Spectrogram time frame"]')}.value`,
  'keyboard selects the final full frame and keeps both lab views synchronized')
  for (const preset of ['harmonics', 'impulse', 'noise', 'transients', 'pair', 'constant']) {
    await change('fft-lab', 'Signal preset', preset)
    await check(`${frame}.includes('hop 128 samples') && !!${bin}`, `loads the ${preset} preset`)
  }

  await evaluate(`${element('#audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'TDAC' })
  await check(`${element('.audio-search-results a')}?.getAttribute('href').endsWith('#mdct')`, 'audio search finds time-domain aliasing cancellation')
  await enter('.audio-search-results a')
  await check(`${active('mdct')} && ${mdct}.includes('window 128 samples (16 ms) · 64 real coefficients per block') &&
    ${mdct}.includes('one-hop lookahead 8 ms') && Number(${reconstruction}.match(/error ([0-9.e+-]+)/)[1]) < 1e-12 &&
    document.querySelectorAll('${section('mdct')} svg[role=img]').length === 4`,
  'MDCT opens with full reconstruction, four linked plots, and explicit overlap and lookahead geometry')
  await change('mdct', 'MDCT signal', 'impulse')
  await change('mdct', 'Inspect reconstructed sample', 306)
  await check(`${overlap}.includes('w₁² + w₂² = 1.0000') && ${overlap}.includes('= 0.600000 FS') &&
    ${overlap}.includes('input 0.600000 FS')`, 'overlap adds to the original impulse when quantization is off')
  await change('mdct', 'Coefficient quantization step', 1)
  await check(`Number(${reconstruction}.match(/error ([0-9.e+-]+)/)[1]) > 0.01`, 'coefficient quantization raises reconstruction error')
  await change('mdct', 'Coefficient quantization step', 0)
  await change('mdct', 'MDCT advance', 128)
  await change('mdct', 'Inspect reconstructed sample', 0)
  await check(`${reconstruction}.includes('windows starting at -128 and 0') && ${reconstruction}.includes('leading zeros')`,
  'first overlap includes the leading padded block')
  await evaluate(`${element('input[aria-label="Inspect reconstructed sample"]').concat('.focus()')}`)
  await press('End', 'End', 35)
  await check(`${reconstruction}.includes('[512, 613)') && ${reconstruction}.includes('trailing zeros') &&
    Number(${reconstruction}.match(/error ([0-9.e+-]+)/)[1]) < 1e-12`,
  'final partial interval retains both contributions with trailing zero padding')

  await send('Page.navigate', { url: `${app}/#/audio/physics-of-sound#harmonics` })
  await check(active('harmonics'), 'direct Physics link opens the harmonics section')
  await enter(`${section('harmonics')} a[href$="#fft-lab"]`)
  await check(active('fft-lab'), 'the Physics harmonics lab links to a measured FFT')
  await evaluate('history.back()')
  await check(active('harmonics'), 'browser history restores the harmonics heading')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${dsp}#mdct` })
  await check(`${active('mdct')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${element('#mdct')}.getBoundingClientRect().top >= ${element('.audio-sidebar')}.getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-dsp-plot, .audio-spectrogram')].every((plot) => plot.getBoundingClientRect().right <= innerWidth)`,
  '390 px reduced-motion layout fits FFT, spectrogram, and MDCT plots and clears the sticky navigation')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
