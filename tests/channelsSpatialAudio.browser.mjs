// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/channels-and-spatial-audio'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (id) => `document.activeElement?.id === '${id}'`
const section = (id) => `section[aria-labelledby=${id}]`
const channel = section('speaker-memory')
const matrix = section('mixing-matrix')
const compatibility = section('compatibility')
const channelStatus = `${element('.audio-channel-status')}?.textContent`
const matrixSum = `${element('.audio-matrix-sum')}?.textContent`
const outcome = `${element('.audio-compatibility-outcome')}?.textContent`
const compatibilityDetail = `${element('.audio-compatibility-detail')}?.textContent`

async function choose(sectionSelector, label, value) {
  await evaluate(`(() => {
    const control = [...document.querySelectorAll(${JSON.stringify(`${sectionSelector} label`)})]
      .find((label) => label.firstChild.textContent.trim() === ${JSON.stringify(label)}).querySelector('select');
    control.value = ${JSON.stringify(value)};
    control.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function fill(selector, value) {
  await evaluate(`(() => {
    const control = ${element(selector)};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(control, ${JSON.stringify(value)});
    control.dispatchEvent(new InputEvent('input', { bubbles: true }));
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1350, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#speaker-memory` })
  await check(`${active('speaker-memory')} && ${channelStatus}.includes('bytes [12, 14)') && document.querySelectorAll('.audio-speaker-map .audio-speaker-node').length === 6 &&
    document.querySelectorAll('.audio-speaker-wire').length === 6`,
  'direct link focuses the speaker lab, which draws six routes and reads the packed FL word')

  await choose(channel, 'Layout and declared order', 'opus51')
  await choose(channel, 'Inspect source slot', 'FC')
  await check(`${channelStatus}.includes('Slot 1 (FC source) → FC') && ${channelStatus}.includes('bytes [14, 16)') &&
    ${element(channel)}.textContent.includes('0x0000003f')`, 'Ogg family 1 places center in slot 1 and identifies the equivalent WAVE mask')
  await choose(channel, 'Assign source to speaker', 'FR')
  await check(`${channelStatus}.includes('FC source) → FR') && ${element(channel)}.textContent.includes('Read slots [0, 2, 1, 3, 4, 5]')`, 'assigning a new speaker exchanges two labels and keeps the source in memory')
  await enter(`${channel} .audio-spatial-actions button:nth-child(2)`)
  await check(`${channelStatus}.includes('Slot 2 (FC source) → FR') && ${channelStatus}.includes('bytes [16, 18)') && ${element(channel)}.textContent.includes('Order matches.')`,
  'keyboard reorder moves the PCM word and preserves its assigned speaker')
  await choose(channel, 'PCM memory', 'planar')
  await check(`${channelStatus}.includes('plane 2') && ${channelStatus}.includes('bytes [14, 16)')`, 'switching to planar recalculates the plane and exact byte span')
  await enter(`${channel} [aria-label="Solo source"]`)
  await check(`document.querySelectorAll('.audio-speaker-map [data-audible=false]').length === 5`, 'solo silences the other five routes')
  await enter(`${channel} [aria-label="Mute source"]`)
  await check(`${channelStatus}.includes('→ 0 after monitor controls') && document.querySelectorAll('.audio-speaker-map [data-audible=false]').length === 6`, 'mute overrides solo without changing the stored word')
  await choose(channel, 'Layout and declared order', 'waveSide51')
  await check(`${element(channel)}.textContent.includes('0x0000060f')`, '6-channel side preset has a different mask')
  await choose(channel, 'Layout and declared order', 'opus71')
  await check(`document.querySelectorAll('.audio-speaker-wire').length === 8 && ${element(channel)}.textContent.includes('FL, FC, FR, SL, SR, BL, BR, LFE')`, '7.1 Ogg order routes eight speaker feeds')
  await choose(channel, 'Layout and declared order', 'opus51')
  await choose(channel, 'Inspect source slot', 'FC')
  await choose(channel, 'Target slot order', 'waveBack51')
  await check(`${element(channel)}.textContent.includes('Read slots [0, 2, 1, 5, 3, 4]')`, 'a WAVE target calculates a cross-convention mapping for the same speaker roles')
  await enter(`${channel} .audio-spatial-actions button:nth-child(3)`)
  await check(`${channelStatus}.includes('Slot 2 (FC source) → FC') && ${channelStatus}.includes('bytes [16, 18)') && ${element(channel)}.textContent.includes('Order matches.')`,
  'matching the target order moves the center word to slot 2 and keeps it assigned to center')

  await enter(`${matrix} .audio-spatial-actions button:nth-child(2)`)
  await check(`${matrixSum}.includes('= 0 after gain') && ${element(matrix)}.textContent.includes('Mid 0 · Side 0.5')`, 'opposite input signs cancel in the stereo-to-mono preset')
  await choose(matrix, 'Mix preset', 'surround51')
  await enter(`${matrix} .audio-spatial-actions button:nth-child(1)`)
  await check(`${matrixSum}.includes('2.41421 after gain') && document.querySelectorAll('.audio-matrix-result[data-clips=true]').length === 2`,
  'coherent 5.1 channels exceed full scale and both raw outputs clip at unity gain')
  await choose(matrix, 'LFE policy', 'include')
  await check(`${matrixSum}.includes('(LFE: 1 × 0.5 = 0.5)') && ${matrixSum}.includes('2.91421 after gain')`, 'opting to include LFE adds the editable column')
  await fill(`${matrix} input[aria-label="Output 1 × input 4 coefficient"]`, '0.25')
  await fill(`${matrix} .audio-spatial-controls input[type=number]`, '0.25')
  await check(`${matrixSum}.includes('(LFE: 1 × 0.25 = 0.25)') && ${matrixSum}.includes('0.66605 after gain') && !${element('.audio-matrix-result[data-clips=true]')}`,
  'edited coefficient and master attenuation update products and clear clipping')
  await fill(`${matrix} input[aria-label="Input 1 (FL) sample"]`, '2')
  await check(`!!${element('.audio-matrix-error')} && !${element('.audio-matrix-sum')}`, 'out-of-scale samples suspend the matrix result')
  await choose(matrix, 'Mix preset', 'surround71')
  await choose(matrix, 'Inspect output row', '1')
  await check(`${matrixSum}.includes('(SR: 0.5 × 0.5 = 0.25)') && ${matrixSum}.startsWith('FR =')`, 'the 7.1 right row includes right-side surround')
  await choose(matrix, 'Mix preset', 'custom')
  await choose(matrix, 'Custom inputs', '2')
  await choose(matrix, 'Custom outputs', '1')
  await fill(`${matrix} input[aria-label="Input 1 name"]`, 'Voice')
  await fill(`${matrix} input[aria-label="Output 1 × input 2 coefficient"]`, '-1')
  await check(`${matrixSum}.includes('Voice: 0.5 × 1 = 0.5') && ${matrixSum}.includes('= 0 after gain') &&
    document.querySelectorAll('.audio-matrix-result').length === 1`, 'custom dimensions, label and negative coefficient control live output')

  await check(`${outcome}.includes('Preserve')`, 'matching 5.1 labels preserve decoded speaker feeds')
  await choose(compatibility, 'Modeled condition', 'os')
  await check(`${outcome}.includes('Downmix') && ${compatibilityDetail}.includes('negotiates stereo')`, 'OS stereo fallback changes output while decode remains supported')
  await choose(compatibility, 'Modeled condition', 'decoder')
  await check(`${outcome}.includes('Stop at Decoder') && document.querySelectorAll('.audio-compatibility-stages [data-status=Blocked]').length === 4`,
  'decoder rejection blocks the downstream browser-to-output stages')
  await choose(compatibility, 'Modeled condition', 'healthy')
  await choose(compatibility, 'Encoded asset', 'ambisonic')
  await choose(compatibility, 'Requested output', 'unmapped')
  await check(`${outcome}.includes('Stop at Output configuration') && ${compatibilityDetail}.includes('lacks a sound-field renderer')`, 'decoded Ambisonics cannot route as ordinary stereo')
  await choose(compatibility, 'Requested output', 'headphones')
  await check(`${outcome}.includes('Render') && ${compatibilityDetail}.includes('two binaural ear signals')`, 'the binaural renderer changes four sound-field components to two ear signals')
  await enter('.audio-compatibility-stages li:nth-child(2) button')
  await check(`${compatibilityDetail}.includes('family 2') && ${compatibilityDetail}.includes('ACN order')`, 'keyboard inspection surfaces the selected asset’s mapping')

  await evaluate(`${element('#audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'mid-side' })
  await check(`${element('.audio-search-results a')}?.getAttribute('href').endsWith('#mixing-matrix')`, 'search resolves mid-side to the matrix anchor')
  await enter('.audio-search-results a')
  await check(active('mixing-matrix'), 'search moves heading focus')
  await evaluate('history.back()')
  await check(active('speaker-memory'), 'history restores focus to the speaker lab')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'Samples, Frames, Packets and Buffers'`, 'pager opens the previous chapter')
  await enter('.audio-chapter-pager a[rel=next]')
  await check(`document.activeElement.textContent === 'Channels and Spatial Audio'`, 'pager returns to the spatial chapter')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#mixing-matrix` })
  await check(`${active('mixing-matrix')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${element('#mixing-matrix')}.getBoundingClientRect().top >= ${element('.audio-sidebar')}.getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-spatial-scroll')].filter((plot) => plot.querySelector('svg')).every((plot) => plot.scrollWidth > plot.clientWidth)`,
  '390 px reduced-motion layout contains scrollable graphics and keeps the anchor below the sticky navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(active('practice'), 'mobile navigation reaches the exercise')
  await evaluate(`${element(`${section('practice')} summary`)}.focus()`)
  await press('Enter', 'Enter', 13)
  await check(`${element(`${section('practice')} details`)}.open && ${element(`${section('practice')} details`)}.textContent.includes('0.566')`,
  'keyboard reveals the worked center and LFE contributions')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
