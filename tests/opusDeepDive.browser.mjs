// Run against Vite and Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/opus-deep-dive'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const selector = (id) => `section[aria-labelledby=${id}]`
const section = (id) => `document.querySelector('${selector(id)}')`
const content = (id, value) => `${section(id)}?.textContent.includes(${JSON.stringify(value)})`
const focus = (id) => `document.activeElement?.id === '${id}'`

async function choose(element, value) {
  await evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(element)});
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function setText(element, value) {
  await evaluate(`document.querySelector(${JSON.stringify(element)}).focus(); document.querySelector(${JSON.stringify(element)}).select()`)
  await send('Input.insertText', { text: value })
}

async function navigate(anchor) {
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#${anchor}` })
  await check(focus(anchor), `direct navigation focuses ${anchor}`)
}

async function follow(anchor) {
  await enter(`.audio-chapter-links a[href$="#${anchor}"]`)
  await check(focus(anchor), `chapter navigation focuses ${anchor}`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await navigate('opus-toc')
  await check(content('opus-toc', '1 × 20 ms = 20 ms · 960 ticks'), 'TOC default parses one 20 ms frame')
  await choose(`${selector('opus-toc')} select`, 'FB C3 02 01 02 01 02 02 03 03 03 00 00')
  await check(`${content('opus-toc', '3 × 20 ms = 60 ms · 2,880 ticks')} && ${content('opus-toc', 'Padding length field')}`, 'code 3 exposes VBR and padding fields')
  await setText(`${selector('opus-toc')} textarea`, 'FB 07')
  await check(content('opus-toc', 'at most 120 ms'), 'duration overflow leaves the TOC visible with an error')

  await follow('opus-aggregation')
  await choose(`${selector('opus-aggregation')} select`, '3')
  await check(content('opus-aggregation', 'Code 1 · 120 ms of audio · 25 packet bytes'), 'configuration change adapts the frame-count cap')
  await evaluate(`document.querySelector('${selector('opus-aggregation')} input[type=range]').focus()`)
  await press('ArrowLeft', 'ArrowLeft', 37)
  await check(content('opus-aggregation', 'Code 0 · 60 ms of audio · 13 packet bytes'), 'keyboard changes aggregation and its byte layout')

  await follow('ogg-packet-lacing')
  await check(`${content('ogg-packet-lacing', 'Packet 2 · 255 B · 2 page fragments')} && ${content('ogg-packet-lacing', 'zero-byte terminator')}`,
    'synthetic Ogg page boundary reconstructs an exact-multiple packet')
  await choose(`${selector('ogg-packet-lacing')} select`, '3')
  await check(content('ogg-packet-lacing', 'Packet 3 · 41 B · 1 page fragment'), 'selecting another packet changes the fragment readout')

  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: `${selector('ogg-packet-lacing')} input[type=file]` })
  const fixture = fileURLToPath(new URL('./fixtures/opus-mono-48k.opus', import.meta.url))
  await send('DOM.setFileInputFiles', { nodeId, files: [fixture] })
  await check(`${content('ogg-packet-lacing', '504 bytes read, 3 pages, 7 reconstructed packets')} &&
    ${content('ogg-packet-lacing', '3600 PCM samples per channel')} && ${content('ogg-packet-lacing', 'EOS trim 888 ticks')}`,
    'the real Ogg Opus fixture verifies CRCs, frame timing and end trim')
  await enter(`${selector('ogg-packet-lacing')} button[aria-expanded=false]`)
  await check(`${section('ogg-packet-lacing')}.querySelectorAll('tbody tr').length === 3`, 'show all pages exposes the BOS and EOS records')

  const delayed = await evaluate(`(() => {
    const field = ${section('ogg-packet-lacing')}.querySelector('input');
    const oldArrayBuffer = Blob.prototype.arrayBuffer;
    let release;
    function setFile(bytes, name) {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(bytes)], name, { type: 'audio/ogg' }));
      field.files = transfer.files;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    Blob.prototype.arrayBuffer = function () {
      return new Promise((resolve) => { release = () => resolve(oldArrayBuffer.call(this)); });
    };
    try {
      setFile(Array(27).fill(0), 'superseded.ogg');
      setFile([79], 'replacement.ogg');
    } finally {
      Blob.prototype.arrayBuffer = oldArrayBuffer;
      release?.();
    }
    return !!release;
  })()`)
  assert.equal(delayed, true, 'replacement happened during an asynchronous read')
  await check(`${content('ogg-packet-lacing', 'replacement.ogg')} &&
    ${content('ogg-packet-lacing', 'Incomplete Ogg page header')} &&
    !${content('ogg-packet-lacing', 'superseded.ogg')} &&
    !${section('ogg-packet-lacing')}.querySelector('select')`, 'a replaced read cannot publish stale packets')
  await send('DOM.setFileInputFiles', { nodeId, files: [fixture] })
  await check(content('ogg-packet-lacing', '504 bytes read'), 'a valid selection works again after a malformed file')
  await enter(`${selector('ogg-packet-lacing')} .opus-controls button`)
  await check(`${content('ogg-packet-lacing', 'Synthetic example · four pages')} &&
    ${section('ogg-packet-lacing')}.querySelector('input[type=file]').files.length === 0`,
    'returning to the example clears the picker for same-file selection')
  await send('DOM.setFileInputFiles', { nodeId, files: [fixture] })
  await check(content('ogg-packet-lacing', '504 bytes read'), 'the same local file can be selected again')


  await follow('opus-granule-trim')
  await check(`${content('opus-granule-trim', '[0, 8640)')} && ${content('opus-granule-trim', 'discard 4552 ticks')}`, 'trim and seek report exact default timing')
  await choose(`${selector('opus-granule-trim')} select`, '4800')
  await check(`${content('opus-granule-trim', '[4800, 13440)')} && ${content('opus-granule-trim', 'granule 5760')}`, 'cropped origin offsets both PCM and seek coordinates')
  await evaluate(`${section('opus-granule-trim')}.querySelectorAll('input[type=range]')[2].focus()`)
  await press('Home', 'Home', 36)
  await check(content('opus-granule-trim', 'Packet 1, granule 4800 · stream start'), 'near-start seek decodes from the origin')

  await follow('opus-loss-recovery')
  await choose(`${selector('opus-loss-recovery')} select`, 'burst')
  await check(`${content('opus-loss-recovery', 'LostPLC')} && ${content('opus-loss-recovery', 'FEC from the 60 ms packet')}`, 'a two-packet burst uses PLC and FEC on different intervals')
  await evaluate(`document.querySelector('${selector('opus-loss-recovery')} .opus-checkbox:last-child input').focus()`)
  await press(' ', 'Space', 32)
  await check(`!${content('opus-loss-recovery', 'FEC from the 60 ms packet')}`, 'no lookahead falls back to concealment')
  await choose(`${selector('opus-loss-recovery')} select`, 'silence')
  await check(content('opus-loss-recovery', 'SuppressedComfort noise'), 'DTX intervals show generated comfort noise')

  await setText('#audio-reference-search', 'ogg lacing')
  await enter('.audio-search-results a[href$="#ogg-packet-lacing"]')
  await check(focus('ogg-packet-lacing'), 'audio search opens Ogg lacing')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check("document.activeElement?.textContent === 'AAC Deep Dive'", 'previous chapter opens from the pager')
  await evaluate('history.back()')
  await check(focus('ogg-packet-lacing'), 'history restores the packet lacing anchor')
  await send('Page.navigate', { url: `${app}/#/audio/audio-codec-encyclopedia#codec-opus` })
  await check(focus('codec-opus'), 'codec record deep link is available')
  await enter('a[href$="opus-deep-dive#opus-toc"]')
  await check(focus('opus-toc'), 'codec record links directly to the packet inspector')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await navigate('opus-carriage')
  await check(`innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    document.getElementById('opus-carriage').getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`,
    '390 px layout contains inspector controls and tables below the sticky navigation')
  await enter('.audio-sidebar-toggle')
  await follow('practice')
  await enter('.audio-exercise summary')
  await check("document.querySelector('.audio-exercise[open]')?.textContent.includes('exactly 30 ms')", 'keyboard opens the worked exercise')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  close()
}
