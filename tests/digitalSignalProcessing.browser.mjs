// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/digital-signal-processing'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (id) => `document.activeElement?.id === '${id}'`
const section = (id) => `section[aria-labelledby=${id}]`
const readout = (id) => `${element(`#${id}`)}?.textContent`
const response = readout('dsp-filter-response')
const sample = readout('dsp-filter-sample')
const convolution = readout('dsp-convolution-result')
const transfer = readout('dsp-transfer')
const envelope = readout('dsp-envelope')
const filter = section('filter-lab')
const convolutionLab = section('convolution')
const dynamics = section('dynamics')

async function setRange(lab, label, value) {
  await evaluate(`(() => {
    const field = [...document.querySelectorAll(${JSON.stringify(`${lab} label`)})]
      .find((label) => label.firstChild.textContent.trim() === ${JSON.stringify(label)});
    const control = field.querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(control, ${JSON.stringify(value)});
    control.dispatchEvent(new InputEvent('input', { bubbles: true }));
  })()`)
}

async function choose(lab, label, value) {
  await evaluate(`(() => {
    const field = [...document.querySelectorAll(${JSON.stringify(`${lab} label`)})]
      .find((label) => label.firstChild.textContent.trim() === ${JSON.stringify(label)});
    const control = field.querySelector('select');
    control.value = ${JSON.stringify(value)};
    control.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1350, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#filter-lab` })
  await check(`${active('filter-lab')} && ${response}.includes('At 1000 Hz, theoretical gain -3.01 dB, phase -90.0°') &&
    document.querySelectorAll('${filter} svg[role=img]').length === 4 && ${response}.includes('Measured input -12.04 dBFS')`,
  'direct link focuses the filter section and all four plots match the default Butterworth readout')

  await choose(filter, 'Filter design', 'high-pass')
  await evaluate(`${element(`${filter} .audio-dsp-controls:nth-of-type(3) input`)}?.focus()`)
  await setRange(filter, 'Inspect frequency bin', 0)
  await check(`${response}.includes('At 0 Hz') && ${response}.includes('phase undefined at a null')`, 'high-pass has a DC null with no defined phase')
  await setRange(filter, 'Inspect frequency bin', 32)
  await choose(filter, 'Filter design', 'band-pass')
  await choose(filter, 'Q', '8')
  await check(`${response}.includes('theoretical gain 0.00 dB') && ${response}.includes('group delay 22.63 samples')`,
  'high-Q band-pass retains unity gain and increases delay at center')
  await choose(filter, 'Input signal', 'burst')
  await setRange(filter, 'Inspect filter sample', 47)
  await check(`${sample}.includes('Input 0.0000, filtered 0.0000')`, 'the causal filter has no output before the burst')
  await setRange(filter, 'Inspect filter sample', 68)
  await check(`${sample}.includes('Input 0.0000') && !${sample}.includes('filtered 0.0000')`, 'the high-Q band-pass rings after the burst')

  await choose(filter, 'Filter design', 'peaking-eq')
  await setRange(filter, 'EQ gain', -9)
  await check(`${response}.includes('theoretical gain -9.00 dB')`, 'peaking EQ gain is editable')
  await choose(filter, 'Filter design', 'moving-average')
  await choose(filter, 'Response view', 'delay')
  await setRange(filter, 'FIR taps', 7)
  await setRange(filter, 'Inspect filter sample', 2)
  await check(`${response}.includes('group delay 3.00 samples') && ${sample}.includes('Impulse response 0.1429') &&
    !!${element(`${filter} svg[aria-label*="Group delay"]`)}`, 'seven FIR taps change both group delay and the impulse response')
  await choose(filter, 'Input signal', 'offset')
  await setRange(filter, 'Inspect frequency bin', 9)
  await check(`${response}.includes('At 281.25 Hz') && Number(${response}.match(/Measured input (-?[0-9.]+)/)[1]) > -20`,
  'the off-bin tone leaks into the next bin')
  await choose(filter, 'Input signal', 'aligned')
  await check(`Number(${response}.match(/Measured input (-?[0-9.]+)/)[1]) < -240`, 'the bin-centered record leaves the adjacent bin near numerical zero')

  await enter('.audio-chapter-links [href$="#convolution"]')
  await check(`${active('convolution')} && ${convolution}.includes('y[0] = 0.25 + 0 + 0 = 0.25') &&
    document.querySelectorAll('${convolutionLab} tr[data-edge=true]').length === 2`, 'convolution starts with two padded inputs')
  await enter(`${convolutionLab} .audio-trace-controls button:nth-child(2)`)
  await check(`${convolution}.includes('y[1] = 0.5 + 0.5 + 0 = 1')`, 'keyboard step reveals the next three products and their sum')
  await evaluate(`${element(`${convolutionLab} input[type=range]`)}.focus()`)
  await press('End', 'End', 35)
  await check(`${convolution}.includes('y[5] = 0 + 0 + (-0.25) = -0.25') && ${element(`${convolutionLab} .audio-trace-controls button:nth-child(2)`)}.disabled`,
  'keyboard range reaches the zero-padded tail and disables the next button')
  await choose(convolutionLab, 'Convolution preset', 'impulse')
  await check(`${convolution}.includes('y[0] = 0.25 + 0 + 0 = 0.25')`, 'switching to the impulse starts at sample zero')
  await enter(`${convolutionLab} .audio-trace-controls button:nth-child(2)`)
  await check(`${convolution}.includes('y[1] = 0 + 0.5 + 0 = 0.5')`, 'impulse preset recovers the selected tap')
  await enter(`${convolutionLab} .audio-trace-controls button:nth-child(3)`)
  await check(`${convolution}.includes('y[0] =')`, 'reset restores the first output position')

  await enter('.audio-chapter-links [href$="#dynamics"]')
  await check(`${active('dynamics')} && ${transfer}.includes('steady output -15.00 dBFS') &&
    ${envelope}.includes('target gain -12.00 dB') && ${envelope}.includes('output -2.39 dBFS')`,
  'default transfer and transient differ because attack takes time')
  await setRange(dynamics, 'Attack', 0)
  await check(`${envelope}.includes('applied gain -12.00 dB') && ${envelope}.includes('output -14.00 dBFS')`, 'zero attack applies the target immediately')
  await setRange(dynamics, 'Inspect compressor time', 162)
  await check(`${envelope}.includes('target gain 0.00 dB') && ${envelope}.includes('applied gain -11.90 dB')`, 'release retains gain reduction after the transient')
  await setRange(dynamics, 'Release', 0)
  await check(`${envelope}.includes('applied gain 0.00 dB')`, 'zero release restores unity immediately')
  await setRange(dynamics, 'Inspect input level', -18)
  await setRange(dynamics, 'Knee width', 8)
  await setRange(dynamics, 'Makeup gain', 2)
  await check(`${transfer}.includes('steady output -16.75 dBFS')`, 'the soft knee bends at the threshold and makeup adds 2 dB')
  await setRange(dynamics, 'Ratio', 1)
  await check(`${transfer}.includes('steady output -16.00 dBFS')`, 'unity ratio leaves only makeup gain')
  await enter(`${dynamics} .audio-trace-controls button`)
  await check(`${transfer}.includes('steady output -15.00 dBFS') && ${envelope}.includes('At 150 ms')`, 'reset restores compressor defaults and readout positions')

  await evaluate(`${element('#audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'spectral leakage' })
  const leakageResult = '.audio-search-results a[href$="#windows-and-leakage"]'
  await check(`!!${element(leakageResult)}`, 'search finds spectral leakage at the finite-record section')
  await enter(leakageResult)
  await check(active('windows-and-leakage'), 'search moves focus to the correct heading')
  await evaluate('history.back()')
  await check(active('dynamics'), 'browser history restores dynamics heading focus')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'Channels and Spatial Audio'`, 'pager opens the prerequisite chapter')
  await enter('.audio-chapter-pager a[rel=next]')
  await check(`document.activeElement.textContent === 'Digital Signal Processing'`, 'pager returns to DSP')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#convolution` })
  await check(`${active('convolution')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${element('#convolution')}.getBoundingClientRect().top >= ${element('.audio-sidebar')}.getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-dsp-plot, .audio-dsp-products')].every((plot) => plot.getBoundingClientRect().right <= innerWidth)`,
  '390 px reduced-motion layout fits all plots and the products table and anchors below sticky navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(active('practice'), 'mobile navigation reaches the exercise')
  await enter(`${section('practice')} summary`)
  await check(`${element(`${section('practice')} details`)}.open && ${element(`${section('practice')} details`)}.textContent.includes('−2.39 dBFS')`,
  'keyboard reveals the steady value and first attack step')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
