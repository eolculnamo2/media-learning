import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5196'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const chapter = '#/audio/ffmpeg-audio-internals'
const memory = '.audio-ffmpeg-memory .audio-stage-readout'
const negotiation = '.audio-ffmpeg-negotiation'
const next = `${negotiation} [aria-label="Trace controls"] button:nth-child(2)`
const contains = (selector, value) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(value)})`

async function choose(selector, value) {
  await evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(selector)})
    select.value = ${JSON.stringify(value)}
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [] })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/${chapter}#ffmpeg-audio-command` })
  await check('document.activeElement.id === "ffmpeg-audio-command"', 'command deep link focuses its heading')
  await check(`${contains('.audio-ffmpeg-command', 'ffmpeg -i input.mp4 -af volume=0.5 -ar 48000 -c:a aac output.m4a')} && document.querySelectorAll('.audio-ffmpeg-stages > li').length === 8`, 'exact command and eight ordered stages appear')
  await enter('a[href$="audio-processing-pipelines#pipeline-ffmpeg"]')
  await check('document.activeElement.id === "pipeline-ffmpeg"', 'link reaches processing pipeline contract')
  const backToCommand = 'section[aria-labelledby="pipeline-ffmpeg"] a[href$="ffmpeg-audio-internals#ffmpeg-audio-command"]'
  await check(`!!document.querySelector(${JSON.stringify(backToCommand)})`, 'processing section renders the reciprocal command link')
  await enter(backToCommand)
  await check('document.activeElement.id === "ffmpeg-audio-command"', 'processing pipeline links back to command')
  await check(`${contains(memory, 'linesize[0] 4128 B')} && ${contains(memory, 'sample byte offset 4096')}`, 'planar frame readout shows per-plane padding and sample address')
  await choose('.audio-ffmpeg-memory label:nth-child(2) select', '10')
  await check(`${contains(memory, 'extended_data[9]')} && ${contains(memory, 'extended_buf[1]')}`, 'extra planar channel uses extended references')
  await choose('.audio-ffmpeg-memory label:nth-child(1) select', 's16')
  await check(`${contains(memory, '1 plane')} && ${contains(memory, 'sample byte offset 20498')}`, 'packed channel uses interleaved offset')
  await evaluate(`document.querySelector('.audio-ffmpeg-memory input[type=range]').focus()`)
  await press('Home', 'Home', 36)
  await check(contains(memory, 'sample byte offset 18'), 'keyboard slider updates selected sample address')

  await check(contains(negotiation, 'volume → auto_aresample_0 → aformat'), 'rate mismatch inserts the observed converter')
  await enter(next)
  await check(`${contains(negotiation, '1098 frames arrive')} && ${contains(negotiation, 'queue residual 74 frames')}`, 'first sink block is split and residual retained')
  for (let step = 1; step < 8; step++) await enter(next)
  await check(`${contains(negotiation, 'PTS 7663 · 17 frames arrive')} && ${contains(negotiation, 'residual 512 frames')}`, 'resampler drain releases 17 frames')
  await enter(next)
  await check(contains(negotiation, 'PTS 7168 · 512 frames submitted'), 'drain submits the short frame')
  await enter(next)
  await check(contains(negotiation, 'Send a null frame'), 'encoder drain follows the short frame')
  await choose('#ffmpeg-audio-rate', '44100')
  await check(contains(negotiation, 'volume → aformat'), 'matched-rate run negotiates directly')
  await enter(`${negotiation} [aria-label="Trace controls"] button:nth-child(3)`)
  await check(contains(negotiation, 'volume → auto_aresample_0 → aformat'), 'reset restores the requested command')
  await enter('section[aria-labelledby="ffmpeg-filter-negotiation"] details summary')
  await check('document.querySelector(\'section[aria-labelledby="ffmpeg-filter-negotiation"] details\').open', 'keyboard reveals drain exercise')

  await check(`${contains('.audio-ffmpeg-probe', '1190 56e5 00')} && ${contains('.audio-ffmpeg-probe', '7,680 total sample frames')}`, 'output probe distinguishes decoder configuration and sample count')
  await choose('#ffmpeg-audio-file', '0')
  await check(`${contains('.audio-ffmpeg-probe', '1210 56e5 00')} && ${contains('.audio-ffmpeg-probe', '7,056 total sample frames')}`, 'input probe shows its rate and decoded duration')
  await evaluate(`document.querySelector('#audio-reference-search').focus()`)
  await send('Input.insertText', { text: 'auto_aresample' })
  await check('!!document.querySelector(\'.audio-search-results a[href$="#ffmpeg-filter-negotiation"]\')', 'filter negotiation is indexed in search')
  await enter('.audio-search-results a[href$="#ffmpeg-filter-negotiation"]')
  await check('document.activeElement.id === "ffmpeg-filter-negotiation"', 'search focuses the negotiation heading')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await check('document.documentElement.scrollWidth <= 391', 'FFmpeg chapter fits a 390 px layout')
  await check('document.querySelector(".audio-ffmpeg-table").scrollWidth > document.querySelector(".audio-ffmpeg-table").clientWidth', 'packet table scrolls inside its labeled region')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
