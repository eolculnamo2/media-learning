// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/audio-compression-fundamentals'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const el = (id) => `document.getElementById(${JSON.stringify(id)})`
const content = (id) => `${el(id)}?.textContent`
const focus = (id) => `document.activeElement?.id === ${JSON.stringify(id)}`
const budget = content('compression-budget-readout')
const band = content('compression-band-readout')
const stage = content('compression-stage-description')
const trace = content('compression-trace-readout')
const traceControls = 'section[aria-labelledby=block-trace] .audio-trace-controls'

async function choose(id, value) {
  await evaluate(`(() => {
    const field = ${el(id)};
    field.value = ${JSON.stringify(String(value))};
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function bound(id, end) {
  await evaluate(`${el(id)}.focus()`)
  await press(end ? 'End' : 'Home', end ? 'End' : 'Home', end ? 35 : 36)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1350, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#masking-lab` })
  await check(`${focus('masking-lab')} && ${budget}.includes('12 header + 36 payload + 0 unused = 48 bits') &&
    document.querySelectorAll('section[aria-labelledby=masking-lab] svg[role=img]').length === 2`,
  'direct lab deep link focuses its heading and renders allocation and error plots')

  await choose('compression-band', 2)
  await check(`${band}.includes('Band 2, bins 8–11') && ${band}.includes('12 Rice payload bits')`,
    'inspect the masked allocation to band 2')
  await choose('compression-allocation', 'energy')
  await check(`${band}.includes('0 Rice payload bits') && ${budget}.includes('12 header + 35 payload + 1 unused = 48 bits') &&
    ${budget}.includes('0.058583 FS')`, 'the same cap gives the unweighted allocation and smaller PCM RMS error')
  await bound('compression-budget', false)
  await check(`${budget}.includes('12 header + 0 payload + 0 unused = 12 bits')`, 'keyboard reaches the header-only cap')
  await bound('compression-budget', true)
  await check(`${budget}.includes('= 192 bits') && !${band}.includes('0 Rice payload bits')`, 'larger budget restores the omitted band')

  await enter('.audio-chapter-links [href$="#block-trace"]')
  await check(`${focus('block-trace')} && ${stage}.includes('Window the input') && ${trace}.includes('Record index 16')`,
    'trace opens at the window for the same block selected in the allocation lab')
  await enter(`${traceControls} button:nth-child(2)`)
  await check(`${stage}.includes('Transform to signed coefficients') && ${trace}.includes('125 Hz')`, 'keyboard steps from windowed PCM to the MDCT')
  await choose('compression-stage', 2)
  await check(`${stage}.includes('Estimate masking and allocate bits') &&
    ${el('compression-trace-readout')}.querySelector('a')?.getAttribute('href').endsWith('#masking-lab')`,
  'analysis step links the coefficient trace to the allocation')
  await choose('compression-stage', 3)
  await check(`${stage}.includes('Quantize coefficients') && ${trace}.includes('step 0.0625')`, 'quantization readout gives step, index, and reconstructed coefficient')
  await enter(`${traceControls} button:nth-child(2)`)
  await check(`${stage}.includes('Write the header and Rice words') && !!document.querySelector('.audio-compression-bits') && ${trace}.includes('Rice word')`,
    'entropy stage exposes the actual level header and Rice codewords')
  await enter(`${traceControls} button:nth-child(2)`)
  await check(`${stage}.includes('Read words and dequantize') && ${trace}.includes('yields index')`, 'reverse trace recovers an index from the same Rice word')
  await enter(`${traceControls} button:nth-child(2)`)
  await check(`${stage}.includes('Invert and apply synthesis window') && ${trace}.includes('Inverse')`, 'inverse step shows window-weighted synthesis')
  await enter(`${traceControls} button:nth-child(2)`)
  await check(`${stage}.includes('Overlap-add into retained PCM') && ${trace}.includes('Sample 16') && ${trace}.includes('error')`,
    'adjacent block contributions sum to retained PCM with a numerical error readout')
  await choose('compression-preset', 'transient')
  await choose('compression-block', 0)
  await enter(`${traceControls} button:nth-child(3)`)
  await check(`${stage}.includes('Window the input') && ${trace}.includes('Record index -16') && ${trace}.includes('PCM 0.0000 FS')`,
    'trace reset restores the window stage and exposes zero extension for the first block')

  await evaluate(`${el('audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'bit reservoir' })
  await check(`document.querySelector('.audio-search-results a')?.getAttribute('href').endsWith('#rate-control')`, 'search finds the bit reservoir section')
  await enter('.audio-search-results a')
  await check(focus('rate-control'), 'search navigation focuses the rate control heading')
  await evaluate('history.back()')
  await check(focus('block-trace'), 'history restores trace heading focus')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement?.textContent === 'Digital Signal Processing'`, 'pager reaches the prerequisite chapter')
  await enter('.audio-chapter-pager a[rel=next]')
  await check(`document.activeElement?.textContent === 'Audio Compression Fundamentals'`, 'pager reaches the compression chapter')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#block-trace` })
  await choose('compression-stage', 4)
  await check(`${focus('block-trace')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${el('block-trace')}.getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-dsp-plot, .audio-compression-bits dd')].every((item) => item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= innerWidth)`,
  '390 px reduced-motion layout fits the charts, serial representation, and heading under the mobile navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(focus('practice'), 'mobile navigation reaches the prediction exercise')
  await enter('section[aria-labelledby=practice] summary')
  await check(`document.querySelector('section[aria-labelledby=practice] details')?.open`, 'keyboard reveals the worked prediction')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
