import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5201'
const { send, evaluate, enter, check, runtimeErrors, close } = await connectAudioBrowser()
const route = '#/audio/interactive-audio-engineering-laboratory'
const panel = '#audio-workbench-panel'
const selection = '.audio-workbench-selection'
const summary = '.audio-workbench-summary'

const contains = (selector, value) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(value)})`
const select = (name, value) => evaluate(`(() => {
  const control = document.querySelector('select[name=${name}]')
  control.value = ${JSON.stringify(value)}
  control.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
const input = (name, value) => evaluate(`(() => {
  const control = document.querySelector('input[name=${name}]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(control, ${JSON.stringify(value)})
  control.dispatchEvent(new Event('input', { bubbles: true }))
})()`)
const view = id => enter(`.audio-workbench-views button[name=${id}]`)

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${app}/?acceptance=workbench-${Date.now()}${route}#audio-workbench` })
  await check('document.activeElement?.id === "audio-workbench"', 'laboratory deep link gives heading focus')
  await check('document.querySelectorAll(".audio-workbench-views button").length === 12', 'all twelve linked modes are keyboard reachable')
  await check(contains(summary, '297600 source frames · 2 channels · 48000 Hz · 292 units'), 'default preset drives shared counts')
  await check(contains(selection, 'Unit 1 maps to decoded frames [1024, 2048)'), 'source frame zero links to unit after priming')
  await check(contains(panel, '256 plotted frames'), 'waveform is bounded')
  await input('benchSource', '2400')
  await check(contains(selection, 'Unit 3 maps to decoded frames [3072, 4096)'), 'sample selection travels to codec coordinates')
  await view('pcm')
  await check(contains(panel, 'Inspecting source sample frame 2400 at 1/20 s'), 'PCM shows exact time for selected sample')
  await check('document.querySelectorAll("[aria-label=\\"PCM values by channel\\"] tbody tr").length === 2', 'PCM displays both channels')
  await view('memory')
  await check(contains(panel, '[9600, 9602)'), 'channel memory shows selected sample byte range')
  await select('workbenchChannel', '1')
  await check(contains(`${panel} tr[data-selected="true"]`, '[9602, 9604)'), 'channel selection highlights the correct packed bytes')
  await view('spectrum')
  await check(contains(panel, 'source [2272, 2528)'), 'selected sample chooses the spectrum window')
  await input('benchBin', '5')
  await check(contains(panel, 'Bin 5 · 937.5 Hz'), 'bin selection updates spectrum inspection')
  await check(`${contains(selection, 'Spectrum bin 5 describes a window')} && !${contains(selection, 'maps to decoded frames')}`, 'bin selection does not invent a codec link')
  await view('frames')
  await input('benchUnit', '0')
  await check(contains(selection, 'This unit contains no retained source frames'), 'priming-only selection does not invent a PCM link')
  await view('units')
  await check(contains(panel, '128000 bits/s payload model'), 'access-unit view displays its byte-budget model')
  await check(contains(`${panel} tr[data-selected="true"]`, '[0, 341)'), 'access-unit preview keeps selection')
  await view('tables')
  await check(contains(`${panel} tr[data-selected="true"]`, '[0, 341)'), 'flat sample reconstruction resolves the selected unit')
  await view('segments')
  await input('benchSegment', '1')
  await check(contains(selection, 'Segment 1 covers units [94, 188)'), 'fragment tab selects a whole range of codec units')
  await check(contains(panel, 'continuity continuous · previous end 96256 ticks'), 'fragment tfdt and previous decode end reconcile')
  await check('document.querySelectorAll("[aria-label=\\"Fragment run preview\\"] tbody tr").length > 0', 'fragment run metadata resolves address and timing rows')
  await enter('[aria-label="Fragment run preview"] tbody tr:first-child button')
  await check(contains(selection, 'Unit 94 maps to decoded frames [96256, 97280)'), 'fragment run drills into a selected access unit')
  await view('timestamps')
  await check(contains(panel, 'decoded frame 96256 (752/375 s)'), 'A/V map shows the exact boundary')
  await select('workbenchPreset', 'fmp4')
  await check(contains(panel, 'at 60000/1001 fps is 1 (1001/60000 s)'), 'fMP4 preset uses the exact 59.94 video grid')
  await view('trim')
  await select('workbenchPreset', 'trim')
  await check(contains(panel, '14336 decoded frames → 10224 presented frames'), 'independent clip trim reconciles presentation counts')
  await enter('[aria-label="Per-clip trim and presentation"] tbody tr:nth-child(2) button')
  await check(contains(selection, 'Clip 2 selected. Retained source [5112, 10224)'), 'clip selection identifies a range without fabricating a unit')
  await view('playback')
  await select('workbenchPreset', 'aac')
  await input('benchCallback', '0')
  await check(contains(panel, 'Callback 0 at 10000 µs'), 'queue callback shows time and occupancy')
  await view('latency')
  await check(contains(panel, 'Callback 0 occupancy: 960 PCM frames = 1/50 s'), 'device selection drives the latency budget')
  await enter('.audio-workbench-settings summary')
  await input('deviceFrames', '240')
  await check(contains(panel, 'Startup fill: 240 PCM frames = 1/200 s'), 'changing configuration invalidates old callback selection')
  await check(contains(selection, 'Source frame 0'), 'safe default selection follows configuration edit')
  await enter('.audio-workbench button:not([name])')
  await check(contains(panel, 'Startup fill: 480 PCM frames = 1/100 s'), 'reset restores originating preset values')
  await view('waveform')
  for (const [id, counts] of Object.entries({
    music: '273420 source frames · 2 channels · 44100 Hz',
    opus: '297600 source frames · 2 channels · 48000 Hz · 311 units',
    pcm: '595200 source frames · 8 channels · 96000 Hz',
    contribution: '595200 source frames · 16 channels · 96000 Hz',
    surround: '297600 source frames · 6 channels · 48000 Hz',
    drift: '28800000 source frames · 2 channels · 48000 Hz',
  })) {
    await select('workbenchPreset', id)
    await check(contains(summary, counts), `${id} preset updates the shared configuration`)
  }
  await input('durationMs', '3600000')
  await input('benchSource', '170000000')
  await check(contains(panel, '256 plotted frames'), 'one-hour waveform stays bounded near the end')
  await check(contains(summary, '172800000 source frames'), 'one-hour source keeps the exact count')
  await view('tables')
  await check('document.querySelectorAll("#audio-workbench-panel tbody tr").length === 12', 'a long-duration sample table materializes a fixed window')
  await input('timescale', '1')
  await check(contains(panel, 'zero-duration entry'), 'coarse time base explains why flat table cannot resolve')
  await input('durationMs', '0')
  await check(contains('[role="alert"]', 'durationMs must be'), 'invalid input is reported inline')
  await input('durationMs', '6200')
  await check(contains(summary, '297600 source frames'), 'valid editing restores the workbench')
  await evaluate('location.hash = "/audio/interactive-audio-engineering-laboratory#audio-workbench-mappings"')
  await check('document.activeElement.id === "audio-workbench-mappings"', 'mapping notes deep link receives focus')
  await evaluate(`(() => {
    const search = document.querySelector('#audio-reference-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'audio engineering laboratory')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await enter('.audio-search-results a[href$="/interactive-audio-engineering-laboratory"]')
  await check('document.activeElement.tagName === "H1" && document.activeElement.textContent.includes("Laboratory")', 'global audio search reaches the workbench')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await view('segments')
  await check('document.documentElement.scrollWidth <= 391', 'mobile workbench retains page-width bounds')
  await check('Array.from(document.querySelectorAll("#audio-workbench-panel .audio-engineering-scroll")).every(node => node.scrollWidth > node.clientWidth)', 'mobile timeline tables scroll within focusable containers')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
