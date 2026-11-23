// Run against Vite and Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/lossless-audio-compression'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const element = (id) => `document.getElementById(${JSON.stringify(id)})`
const content = (id, value) => `${element(id)}?.textContent.includes(${JSON.stringify(value)})`
const focus = (id) => `document.activeElement?.id === ${JSON.stringify(id)}`

async function choose(id, value) {
  await evaluate(`(() => {
    const input = ${element(id)};
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#prediction-lab` })
  await check(focus('prediction-lab'), 'direct navigation focuses the lazy-loaded prediction lab')
  await check(`${content('lossless-block-readout', '46 modeled bits (32 warm-up + 14 Rice + 0 coefficient)')} &&
    ${content('lossless-block-readout', 'Maximum reconstruction error 0 counts')} &&
    ${content('lossless-sample-readout', 'Residual 0 counts. Rice word 1 (1 bit)')}`, 'the default ramp uses one Rice bit for each residual and decodes exactly')
  await check(`document.querySelectorAll('.audio-lossless-lab svg[role=img]').length === 4 &&
    document.querySelectorAll('.audio-lossless-lab .audio-dsp-key').length === 4`, 'waveforms, residual distribution and reconstruction expose labeled D3 views')

  await enter('.audio-lossless-distribution summary')
  await check(`[...document.querySelectorAll('.audio-lossless-distribution tbody tr')].some((row) =>
    row.cells[0].textContent === '0' && row.cells[1].textContent === '0' && row.cells[2].textContent === '14')`,
  'distribution exposes all 14 zero residuals in an accessible table')

  await evaluate(`${element('lossless-sample')}.focus()`)
  await press('ArrowLeft', 'ArrowLeft', 37)
  await check(content('lossless-sample-readout', 'Sample 1. Original -7,776 counts. Reconstructed -7,776 counts. Warm-up'), 'keyboard sample inspection reaches warm-up PCM')
  await choose('lossless-block-size', '8')
  await choose('lossless-block', '3')
  await check(`${content('lossless-block-readout', '38 modeled bits (32 warm-up + 6 Rice + 0 coefficient)')} &&
    ${content('lossless-sample-readout', 'Sample 24. Original -2,624 counts. Reconstructed -2,624 counts. Warm-up')}`,
  'a smaller later block starts with its own PCM warm-up and shows the changed bit cost')
  await choose('lossless-block-size', '16')
  await choose('lossless-signal', 'noise')
  await check(`${content('lossless-block-readout', '256 raw PCM bits. 269 modeled bits')} &&
    ${content('lossless-block-readout', 'Maximum reconstruction error 0 counts')}`,
  'noise can cost more than raw PCM while every sample still reconstructs')

  await choose('lossless-signal', 'tone')
  await choose('lossless-predictor', 'linear')
  await evaluate(`${element('lossless-sample')}.focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${content('lossless-block-readout', '78 modeled bits (32 warm-up + 38 Rice + 8 coefficient)')} &&
    ${content('lossless-sample-readout', 'Predicted 10,165 counts. Residual 2 counts. Rice word 00001 (5 bits)')}`,
  'linear taps change the plotted prediction and the actual Rice word')

  await evaluate(`${element('audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'residual histogram' })
  await check(`document.querySelector('.audio-search-results a')?.getAttribute('href').endsWith('#prediction-lab')`, 'global search finds the lab')
  await enter('.audio-search-results a')
  await check(focus('prediction-lab'), 'keyboard search activation focuses the lab heading')
  await enter('.audio-chapter-links a[href$="#integrity"]')
  await check(focus('integrity'), 'chapter navigation focuses the integrity section')
  await evaluate('history.back()')
  await check(focus('prediction-lab'), 'browser history restores the lab anchor')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement?.textContent === 'Opus Deep Dive'`, 'pager reaches the prior chapter')
  await enter('.audio-chapter-pager a[rel=next]')
  await check(`document.activeElement?.textContent === 'Lossless Audio Compression'`, 'pager returns to the lossless chapter')

  await send('Page.navigate', { url: `${app}/#/audio/audio-codec-encyclopedia#codec-alac` })
  await check(focus('codec-alac'), 'ALAC encyclopedia record can be opened directly')
  await enter('.audio-codec-record a[href$="lossless-audio-compression#alac"]')
  await check(focus('alac'), 'ALAC codec record links to the packet reconstruction discussion')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#prediction-lab` })
  await check(`${focus('prediction-lab')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${element('prediction-lab')}.getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-lossless-lab svg, .audio-lossless-lab select')].every((item) => item.getBoundingClientRect().right <= innerWidth)`,
  'the 390 px reduced-motion layout fits the lab under sticky navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links a[href$="#practice"]')
  await check(focus('practice'), 'mobile chapter navigation focuses the exercise')
  await enter('section[aria-labelledby=practice] summary')
  await check(`document.querySelector('section[aria-labelledby=practice] details[open]')?.textContent.includes('304 bits')`,
  'keyboard disclosure reveals the larger warm-up cost')
  assert.deepEqual(runtimeErrors, [])
} finally {
  await send('Emulation.clearDeviceMetricsOverride')
  await send('Emulation.setEmulatedMedia', { features: [] })
  close()
}
