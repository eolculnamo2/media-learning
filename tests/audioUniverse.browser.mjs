// Run a Vite server and headless Chrome as in tests/webcodecs.browser.mjs.
// APP_URL=http://127.0.0.1:5178 CDP_URL=http://127.0.0.1:9230 node tests/audioUniverse.browser.mjs
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/the-audio-universe'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()

const active = (id) => `document.activeElement.id === '${id}'`
const selected = (title) => `document.querySelector('.audio-stage[aria-pressed=true]')?.textContent.trim() === ${JSON.stringify(title)}`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#/audio#worked-example` })
  await check(`location.hash === '#${route}#worked-example' && ${active('worked-example')}`, 'audio index preserves the section anchor and focuses its heading after lazy load')
  await check(`document.querySelector('#worked-example').getBoundingClientRect().top >= document.querySelector('.top-nav').getBoundingClientRect().bottom`, 'desktop heading clears the sticky primary navigation')

  await enter('.audio-chapter-links a[href$="#signal-chain"]')
  await check(active('signal-chain'), 'keyboard section navigation focuses the heading')
  await evaluate('history.back()')
  await check(active('worked-example'), 'browser back restores the previous anchor and focus')
  await evaluate('history.forward()')
  await check(active('signal-chain'), 'browser forward restores the section and focus')

  const search = '#audio-reference-search'
  await evaluate(`document.querySelector('${search}').focus()`)
  await send('Input.insertText', { text: 'missing-term' })
  await check(`document.querySelector('.audio-search-status')?.textContent === '0 results'`, 'search reports zero results')
  await evaluate(`document.querySelector('${search}').select()`)
  await send('Input.insertText', { text: 'aac dash microphone' })
  await check(`document.querySelector('.audio-search-results a')?.textContent === 'Microphone-to-speaker pipeline'`, 'search finds a section by its keywords')
  await enter('.audio-search-results a')
  await check(active('pipeline'), 'keyboard navigation to the search result focuses its heading')

  await enter('.audio-stage:nth-of-type(2)')
  await check(selected('Microphone'), 'native stage buttons support keyboard selection')
  await enter('.audio-trace-controls button:nth-of-type(2)')
  await check(selected('ADC → PCM'), 'shared controls step through the stage trace')
  await evaluate('document.querySelector("#universe-sample-index").focus()')
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`document.querySelector('.audio-signal output')?.textContent.startsWith('1 · 0.0208 ms')`, 'keyboard sample inspection updates the textual readout')

  const cases = [
    ['wav', 'Sound pressure', 8, 'Write WAV'],
    ['aac-mp4', 'Sound pressure', 11, 'Encode'],
    ['live', 'Sound pressure', 11, 'Mux / package'],
    ['dash', 'Transport', 5, 'Demux / unpack'],
    ['call', 'Sound pressure', 11, 'Packetize RTP'],
    ['transcode', 'Read source MP4', 6, 'Decode'],
    ['remux', 'Read source MP4', 3, 'Demux source'],
    ['surround', 'Sound pressure', 8, 'Write WAV'],
    ['contribution', 'Sound pressure', 7, 'Read WAV PCM'],
  ]
  for (const [id, first, count, inspected] of cases) {
    await evaluate(`(() => {
      const select = document.querySelector('#universe-preset');
      select.value = '${id}';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
    await check(`${selected(first)} && document.querySelectorAll('.audio-stage').length === ${count}`, `${id} opens at its first stage with all ${count} steps`)
    await evaluate(`Array.from(document.querySelectorAll('.audio-stage')).find((button) => button.textContent.trim() === '${inspected}').click()`)
    await check(selected(inspected), `${id} exposes the ${inspected} stage`)
  }
  await enter('.audio-trace-controls button:last-child')
  await check(`${selected('Sound pressure')} && document.querySelector('#universe-preset').value === 'aac-mp4' && document.querySelector('#universe-sample-index').value === '0'`, 'reset restores preset, first stage, and sample index')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: `${app}/#${route}#pipeline` })
  await check(active('pipeline'), 'direct mobile section link focuses the pipeline heading')
  await check(`innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth && document.querySelector('.audio-chain-scroll').scrollWidth > document.querySelector('.audio-chain-scroll').clientWidth`, '390 px mobile keeps scrolling inside the dense diagram')
  await check(`document.querySelector('#pipeline').getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`, 'mobile heading clears the compact sticky menu')
  await enter('.audio-sidebar-toggle')
  await check(`document.querySelector('.audio-sidebar-toggle').getAttribute('aria-expanded') === 'true' && document.querySelector('#audio-reference-search').getBoundingClientRect().height > 0`, 'mobile discloses chapters and search')
  await enter('.audio-chapter-links a[href$="#practice"]')
  await check(`${active('practice')} && document.querySelector('.audio-sidebar-toggle').getAttribute('aria-expanded') === 'false'`, 'mobile collapses the menu and focuses the new section heading')
  await enter('.audio-exercise summary')
  await check(`document.querySelector('.audio-exercise').open`, 'practice answer is a keyboard-operated disclosure')

  await send('Page.navigate', { url: `${app}/#/webcodecs` })
  await check(`!!document.querySelector('.webcodecs-page')`, 'existing WebCodecs route remains reachable')
  await enter('.top-nav a[href="#/audio"]')
  await check(`location.hash === '#${route}' && document.activeElement.textContent === 'The Audio Universe'`, 'primary navigation opens the audio reference and focuses the chapter title')

  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  close()
}
