import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5194'
const page = await connectAudioBrowser()
const { send, evaluate, check, enter, runtimeErrors } = page
const chapter = '#/audio/audio-processing-pipelines'
const explorer = '.audio-processing-lab'
const input = `${explorer} .audio-processing-boundaries > div:first-child`
const output = `${explorer} .audio-processing-boundaries > div:last-child`
const preset = `${explorer} select`
const button = index => `${explorer} .audio-processing-chain > button:nth-of-type(${index})`
const next = `${explorer} .audio-trace-controls button:nth-child(2)`
const reset = `${explorer} .audio-trace-controls button:last-child`
const contains = (selector, text) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`

async function choose(selector, value) {
  await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, ${JSON.stringify(value)})
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/${chapter}#audio-processing-explorer` })
  await check('document.activeElement.id === "audio-processing-explorer"', 'direct chapter link focuses explorer')
  await check(`document.querySelector('${preset}').options.length === 9`, 'nine distinct presets are available')
  await enter(next)
  await check(`${contains(output, 'AAC-LC packet')} && ${contains(output, 'PTS -1024')}`, 'keyboard stepping shows packet timing at demux')
  await enter(button(4))
  await check(`${contains(explorer, 'Drain decoder')} && ${contains(explorer, '1 → 0 audio packets')}`, 'direct keyboard node selection shows delayed decoder drain')
  await enter(next)
  await check(contains(output, '1472 sample frames'), 'trim retains intended program frame count')
  await enter(reset)
  await check(`${contains(explorer, 'Step 1 of 10')} && document.querySelector('${preset}').value === 'transcode'`, 'reset returns to the current preset’s first step')
  await choose(preset, 'resample')
  await enter(button(2))
  await check(`${contains(input, '44,100 Hz')} && ${contains(output, '48,000 Hz')} && ${contains(explorer, '0 → 26 output PCM frames')}`, 'conversion exposes both rates and delayed output')
  await enter(button(5))
  await check(`${contains(output, '26 sample frames')} && ${contains(output, 'PTS 934')}`, 'resampler drain emits the exact tail interval')
  await choose(preset, 'mix')
  await enter(next)
  await check(`${contains(input, '6 channels')} && ${contains(output, 'FL 0.68284')}`, 'matrix displays input and derived sample values')
  await choose(preset, 'remap')
  await enter(next)
  await check(`${contains(output, 'FL / FC / FR / BL / BR / LFE')} && ${contains(output, 'LFE 0.8')}`, 'remap retains speaker values in the new physical order')
  await choose(preset, 'av')
  await enter(button(12))
  await check(`${contains(input, 'HEVC packet')} && ${contains(input, 'AAC-LC packet')} && ${contains(input, '1/90000 s/tick')}`, 'A/V join inspects packets from both clocks')
  await check(`document.querySelectorAll('${explorer} .audio-processing-links > path.active').length === 3`, 'diagram identifies both upstream codec paths')
  await choose(preset, 'remux')
  await enter(button(3))
  await check(`${contains(input, 'Copied A0')} && ${contains(output, 'Copied A0')} && ${contains(input, 'PTS 48000')} && ${contains(output, 'PTS 1000')}`, 'stream copy preserves payload tag and rescales timestamps')
  await choose(preset, 'live')
  await enter(button(4))
  await check(`${contains(explorer, '640 → 256 PCM frames')} && ${contains(output, 'block 1[0, 384)')}`, 'live FIFO submits across capture block boundaries')
  await enter(button(8))
  await check(`${contains(explorer, '448 → 0 PCM frames')} && ${contains(output, '448 program + 576 zero frames')}`, 'end of capture pads the residual before encoder drain')
  await enter(button(11))
  await check(contains(output, '[256, 489), [489, 746), [746, 957) bytes'), 'live mux presents derived fragment sample offsets')
  await choose(preset, 'audioOnly')
  await enter(button(3))
  await check(`${contains(input, 'H.264 packet')} && !${contains(output, 'H.264 packet')}`, 'audio-only selection removes the video packet before decode')
  await enter(button(8))
  await enter(`${output} summary`)
  await check(`${contains(output, 'WAVE container')} && document.querySelector('${output} details').open && ${contains(output, '5888 payload bytes')}`, 'WAVE packet detail disclosure exposes packed PCM geometry')
  await choose(preset, 'loudness')
  await enter(next)
  await check(contains(explorer, 'Predicted peak is -2 dBTP'), 'two-pass loudness preset predicts peak with gain')
  await enter(next)
  await check(contains(output, 'FL 0.63396'), 'loudness second pass changes tagged PCM values')
  await enter('section[aria-labelledby="audio-processing-explorer"] > details summary')
  await check('document.querySelector(\'section[aria-labelledby="audio-processing-explorer"] > details\').open', 'keyboard reveals stream-copy exercise')
  await choose('#audio-reference-search', 'drain upstream state')
  await enter('.audio-search-results a[href$="#pipeline-drain"]')
  await check('document.activeElement.id === "pipeline-drain"', 'search focuses the drain section')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await choose(preset, 'av')
  await enter(button(12))
  await check(`document.documentElement.scrollWidth <= 391 && document.querySelector('${explorer} .audio-chain-scroll').scrollLeft > 0`, '390 px reduced-motion layout scrolls the selected event within the diagram')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
