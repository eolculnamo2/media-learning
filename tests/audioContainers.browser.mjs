// Run against a local Vite server and Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/audio-containers-and-bitstreams'
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()
const selector = (id) => `section[aria-labelledby=${id}]`
const section = (id) => `document.querySelector(${JSON.stringify(selector(id))})`
const content = (id, value) => `${section(id)}?.textContent.includes(${JSON.stringify(value)})`
const focus = (id) => `document.activeElement?.id === '${id}'`
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url)

async function navigate(id) {
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#${id}` })
  await check(focus(id), `direct navigation focuses ${id}`)
}

async function follow(id) {
  await enter(`.audio-chapter-links a[href$="#${id}"]`)
  await check(focus(id), `chapter link focuses ${id}`)
}

async function fileInput(id, name) {
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: `${selector(id)} input[type=file]` })
  await send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(fixture(name))] })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await navigate('format-anatomy')
  await check(`${section('format-anatomy')}.querySelector('select').options.length === 13 && ${content('format-anatomy', '4 × n')}`,
    'format explorer exposes 13 choices and the initial PCM seek formula')
  await evaluate(`${section('format-anatomy')}.querySelector('select').focus()`)
  await press('ArrowDown', 'ArrowDown', 40)
  await check(`${content('format-anatomy', 'Classic stereo 16-bit PCM WAVE')} && ${content('format-anatomy', '125 µs')} && ${section('format-anatomy')}.querySelectorAll('svg rect').length === 8`,
    'keyboard format selection updates the readout and D3 byte diagram')
  await evaluate(`${section('format-anatomy')}.querySelectorAll('select')[1].focus()`)
  await press('End', 'End', 35)
  await check(`${content('format-anatomy', 'bytes [56, 80)')} && ${content('format-anatomy', '24 B · Media payload')}`,
    'keyboard region selection reports the exact WAVE model payload range')
  await evaluate(`${section('format-anatomy')}.querySelector('select').focus()`)
  await press('End', 'End', 35)
  await check(`${content('format-anatomy', 'Cues')} && ${content('format-anatomy', 'bytes [0, 40)')}`,
    'changing format resets the focused region and shows Matroska seeking')

  await follow('local-wav')
  await check(`${content('local-wav', '[47, 48)')} && ${content('local-wav', '6 sample frames · 1/8000 s')}`,
    'synthetic WAVE shows the odd JUNK pad and exact duration')
  await fileInput('local-wav', 'wave-extensible-51.wav')
  await check(`${content('local-wav', 'FL, FR, FC, LFE, BL, BR')} && ${content('local-wav', '24 valid bits')} &&
    ${content('local-wav', '288 sample frames · 3/500 s')} && ${content('local-wav', 'Requested 68 B')}`,
    'real extensible WAVE parses the precision, roles and PCM geometry without reading the payload')
  await fileInput('local-wav', 'wave-rf64-mono.wav')
  await check(`${content('local-wav', 'RIFF size 82 B · data size 9 B · sample count 9')} &&
    ${content('local-wav', '9 sample frames · 9/8000 s')} && ${content('local-wav', '[89, 90)')} && ${content('local-wav', 'ds64 dataSize')}`,
    'real RF64 resolves sentinel sizes and excludes the pad from PCM')

  const delayed = await evaluate(`(() => {
    const input = ${section('local-wav')}.querySelector('input');
    const original = Blob.prototype.arrayBuffer;
    let release;
    const install = (name, length) => {
      const files = new DataTransfer();
      files.items.add(new File([new Uint8Array(length)], name));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    Blob.prototype.arrayBuffer = function () {
      return new Promise((resolve) => { release = () => resolve(original.call(this)); });
    };
    try {
      install('superseded.wav', 12);
      install('short.wav', 1);
    } finally {
      Blob.prototype.arrayBuffer = original;
      release?.();
    }
    return !!release;
  })()`)
  assert.equal(delayed, true)
  await check(`${content('local-wav', 'short.wav')} && ${content('local-wav', 'Incomplete WAVE form header')} &&
    !${content('local-wav', 'superseded.wav')} && !${section('local-wav')}.querySelector('table')`,
    'a replaced in-flight WAVE scan cannot display stale metadata')
  await enter(`${selector('local-wav')} button`)
  await check(`${content('local-wav', 'Synthetic RIFF/WAV')} && ${section('local-wav')}.querySelector('input').files.length === 0`,
    'reset restores the synthetic WAVE and clears the picker')

  await follow('local-ogg-opus')
  await check(`${content('local-ogg-opus', 'Packet 2 · 255 B · 2 page fragments')} &&
    ${content('local-ogg-opus', 'zero-byte terminator')} && ${content('local-ogg-opus', 'Stored 0x')} &&
    ${content('local-ogg-opus', 'Computed 0x')}`, 'shared Ogg UI shows continuation and page checksum results')
  await fileInput('local-ogg-opus', 'opus-mono-48k.opus')
  await check(`${content('local-ogg-opus', '504 bytes read, 3 pages, 7 reconstructed packets')} &&
    ${content('local-ogg-opus', '3600 PCM samples per channel')} && ${content('local-ogg-opus', 'EOS trim 888 ticks')}`,
    'real Ogg Opus reaches EOS with verified pages and presentation timing')
  const corrupt = await readFile(fixture('opus-mono-48k.opus'))
  corrupt[corrupt.length - 1] ^= 1
  await evaluate(`(() => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(${JSON.stringify([...corrupt])})], 'corrupt.opus'));
    const input = ${section('local-ogg-opus')}.querySelector('input');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
  await check(`${content('local-ogg-opus', 'corrupt.opus')} && !!${section('local-ogg-opus')}.querySelector('button[aria-expanded=false]')`,
    'corrupt file finishes scanning before page expansion')
  await enter(`${selector('local-ogg-opus')} button[aria-expanded=false]`)
  await check(`${content('local-ogg-opus', 'Ogg CRC mismatch on page sequence 2')} &&
    ${content('local-ogg-opus', 'Mismatch')} && ${content('local-ogg-opus', '2 reconstructed packets')}`,
    'checksum corruption leaves only the verified prefix reconstructed')

  await evaluate("document.getElementById('audio-reference-search').focus()")
  await send('Input.insertText', { text: 'RF64 ds64' })
  await enter('.audio-search-results a[href$="#local-wav"]')
  await check(focus('local-wav'), 'audio search finds the local RF64 inspector')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check("document.activeElement?.textContent === 'Lossless Audio Compression'", 'the pager opens the preceding chapter')
  await evaluate('history.back()')
  await check(focus('local-wav'), 'history restores the focused WAVE heading')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await navigate('local-wav')
  await check(`innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    document.getElementById('local-wav').getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`,
    'the 390 px layout contains controls and scrollable ranges below sticky navigation')
  await enter('.audio-sidebar-toggle')
  await follow('practice')
  await enter('.audio-exercise summary')
  await check("document.querySelector('.audio-exercise[open]')?.textContent.includes('[72, 76)')", 'keyboard reveals the sample offset exercise')
  assert.deepEqual(runtimeErrors, [])
} finally {
  close()
}
