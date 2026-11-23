// Run against a Vite server and a headless Chrome CDP tab as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/samples-frames-packets-and-buffers'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const element = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const active = (id) => `document.activeElement?.id === '${id}'`
const section = (id) => `section[aria-labelledby=${id}]`
const hierarchy = section('unit-hierarchy')
const memory = section('pcm-memory')
const fifo = section('capture-fifo')
const hierarchyStatus = `${element(`${hierarchy} [aria-live]`)}?.textContent`
const memoryStatus = `${element(`${memory} [role=status]`)}?.textContent`
const fifoStatus = `${element(`${fifo} [aria-live]`)}?.textContent`
const trace = (button) => `${fifo} .audio-trace-controls button:nth-child(${button})`

async function choose(sectionSelector, label, value) {
  await evaluate(`(() => {
    const control = [...document.querySelectorAll(${JSON.stringify(`${sectionSelector} label`)})]
      .find((label) => label.firstChild.textContent.trim() === ${JSON.stringify(label)}).querySelector('select');
    control.value = ${JSON.stringify(value)};
    control.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function next(count) {
  for (let index = 0; index < count; index++) await enter(trace(2))
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#unit-hierarchy` })
  await check(`${active('unit-hierarchy')} && document.querySelectorAll('.audio-unit-tree-button').length === 10 && ${element('.audio-unit-tree-map')}?.getAttribute('d').startsWith('M')`,
    'direct link focuses the hierarchy and renders ten selectable units with their mapping')
  await enter('.audio-unit-tree-button:nth-of-type(1)')
  await check(`${element('.audio-unit-tree-button[aria-pressed=true]')}?.textContent === 'Capture PCM block' && ${hierarchyStatus}.includes('256 sample frames')`,
    'keyboard selects the capture block and reads out the modeled callback duration')
  await choose(hierarchy, 'Packaging', 'mp4-segment')
  await choose(hierarchy, 'Inspect audio unit', 'media-segment')
  await check(`${hierarchyStatus}.includes('12 audio track samples') && ${hierarchyStatus}.includes('256 ms')`,
    'fragmented MP4 moves the track sample under a segment and changes its readout')
  await choose(hierarchy, 'Codec configuration', 'opus')
  await choose(hierarchy, 'Packaging', 'opus-rtp')
  await choose(hierarchy, 'PCM sample rate', '12000')
  await choose(hierarchy, 'Channel count', '1')
  await choose(hierarchy, 'Opus frame duration', '40')
  await choose(hierarchy, 'Codec frames per Opus packet', '3')
  await choose(hierarchy, 'Inspect audio unit', 'access-unit')
  await check(`${hierarchyStatus}.includes('3 codec frames') && ${hierarchyStatus}.includes('360 decoded sample frames') && !${element('.audio-unit-tree-map')}`,
    'Opus configuration groups three frames, changes PCM counts, and removes the container mapping for RTP')
  await choose(hierarchy, 'Inspect audio unit', 'packet')
  await check(`${hierarchyStatus}.includes('1440 ticks') && ${hierarchyStatus}.includes('30 ms')`, 'RTP timing uses 48 kHz despite the lower selected PCM rate')
  await choose(hierarchy, 'Inspect audio unit', 'sample-frame')
  await check(`${hierarchyStatus}.includes('1 scalar channel value')`, 'mono selection changes the scalar count')

  await check(`${memoryStatus}.includes('[10, 12)') && ${memoryStatus}.includes('allocation 0')`, 'packed stereo highlights the exact R2 word offset')
  await evaluate(`${element(`${memory} .audio-lab-header label:nth-child(2) select`)}.focus()`)
  await press('End', 'End', 35)
  await check(`${memoryStatus}.includes('[20, 22)') && ${memoryStatus}.includes('Plane 1 starts at byte 16') && !!${element('.audio-memory-padding')}`,
    'keyboard chooses planar PCM and padded plane starts change the selected offset')
  await choose(memory, 'Plane backing', 'per-plane-buffer')
  await check(`${memoryStatus}.includes('[4, 6)') && ${memoryStatus}.includes('allocation 1')`, 'independent planes change the owner and relative address')
  for (const [preset, count] of [['mono', 1], ['surround51', 6], ['surround71', 8], ['discrete16', 16]]) {
    await choose(memory, 'Channel preset', preset)
    await choose(memory, 'Channel index', String(count - 1))
    await check(`${memoryStatus}.includes('allocation ${count - 1}') && document.querySelectorAll('.audio-memory-padding').length === ${count} && document.querySelectorAll('.audio-memory-word[data-selected=true]').length === 1`,
      `the ${preset} preset labels ${count} planar lanes and highlights the chosen channel`)
  }

  await next(4)
  await check(`${fifoStatus}.includes('Carry before step768 sample frames') && ${fifoStatus}.includes('New encoder submissions1') && ${fifoStatus}.includes('Carry after step0 sample frames')`,
    'fixed capture submits a full frame only after four keyboard steps')
  await enter(trace(1))
  await check(`${fifoStatus}.includes('Carry after step768 sample frames')`, 'previous step rewinds the simulation')
  await choose(fifo, 'Capture input', 'variable')
  await next(3)
  await check(`${fifoStatus}.includes('New encoder submissions2') && ${fifoStatus}.includes('block 2 offsets [0, 224)') && ${fifoStatus}.includes('Carry after step152 sample frames')`,
    'variable capture splits the third block across two submissions and tracks residual carry')
  await next(2)
  await check(`${fifoStatus}.includes('772 silent frames') && ${fifoStatus}.includes('drain all remaining encoded packets') && !!${element('.audio-fifo-padding')}`,
    'padding policy marks trailing silence and then drains')
  await choose(fifo, 'Final partial-frame policy', 'short')
  await next(5)
  await check(`${fifoStatus}.includes('[2048, 2300)') && !${element('.audio-fifo-padding')}`, 'short policy preserves the residual without padding')
  await choose(fifo, 'Final partial-frame policy', 'drop')
  await next(5)
  await check(`${fifoStatus}.includes('Discarded 252 captured frames') && !!${element('.audio-fifo-drop')}`, 'drop policy shows exact discarded PCM')
  await enter(trace(3))
  await check(`${fifoStatus}.includes('Ready for capture')`, 'reset restores the empty FIFO')
  await choose(fifo, 'Playback speed', '400')
  await enter('.audio-unit-playback button')
  await check(`${fifoStatus}.includes('Capture block 0')`, 'play advances one modeled capture step at the selected speed')
  await enter('.audio-unit-playback button')
  await new Promise((resolve) => setTimeout(resolve, 600))
  await check(`${fifoStatus}.includes('Capture block 0')`, 'pause keeps the modeled state stable')

  await evaluate(`${element('#audio-reference-search')}.focus()`)
  await send('Input.insertText', { text: 'AVPacket' })
  await check(`${element('.audio-search-results a')}?.textContent === 'FFmpeg and WebCodecs objects'`, 'search finds the FFmpeg and WebCodecs terms')
  await enter('.audio-search-results a')
  await check(`${active('api-boundaries')} && document.querySelectorAll('.audio-unit-api dt').length === 4`, 'search opens and focuses all four API boundary definitions')
  await evaluate('history.back()')
  await check(active('unit-hierarchy'), 'browser back restores focus to the hierarchy')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'Audio Mathematics'`, 'the chapter pager returns to Audio Mathematics')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url: `${app}/#${route}#pcm-memory` })
  await check(`${active('pcm-memory')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth && ${element('#pcm-memory')}.getBoundingClientRect().top >= ${element('.audio-sidebar')}.getBoundingClientRect().bottom &&
    [...document.querySelectorAll('.audio-unit-scroll')].every((plot) => plot.scrollWidth > plot.clientWidth)`,
    'the 390 px reduced-motion layout contains scrollable diagrams and clears the sticky mobile navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links [href$="#practice"]')
  await check(active('practice'), 'mobile chapter navigation reaches the exercise')
  await enter(`${section('practice')} summary`)
  await check(`${element(`${section('practice')} details`)}.open && ${element(`${section('practice')} details`)}.textContent.includes('772 silent frames')`,
    'keyboard reveals the independently worked tail duration')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
