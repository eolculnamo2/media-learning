// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/aac-deep-dive'
const { send, evaluate, check, enter, runtimeErrors, close } = await connectAudioBrowser()
const section = (id) => `document.querySelector('section[aria-labelledby=${id}]')`
const content = (id, value) => `${section(id)}?.textContent.includes(${JSON.stringify(value)})`
const focus = (id) => `document.activeElement?.id === '${id}'`

async function choose(selector, value) {
  await evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function type(selector, value) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); document.querySelector(${JSON.stringify(selector)}).select()`)
  await send('Input.insertText', { text: value })
}

async function navigate(anchor) {
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#${anchor}` })
  await check(focus(anchor), `direct navigation focuses ${anchor}`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await navigate('audio-specific-config')
  await check(content('audio-specific-config', '1024/48000 s'), 'fixture extradata shows the LC core duration')
  await choose('#audio-specific-config + p + .aac-lab select', 'he2')
  await check(`${content('audio-specific-config', '2048 sample frames')} && ${content('audio-specific-config', 'PS present')}`, 'HE-AAC v2 shows dual-rate output and PS')
  await choose('section[aria-labelledby=audio-specific-config] .aac-field-focus select', 'extensionSamplingFrequencyIndex')
  await check(`document.querySelector('section[aria-labelledby=audio-specific-config] tr[data-focused=true]')?.textContent.includes('[13, 17)')`,
    'field selection links the focused table row to the plotted bit span')
  await type('section[aria-labelledby=audio-specific-config] input', 'F8')
  await check(content('audio-specific-config', 'Truncated audioObjectType escape'), 'malformed ASC input shows the truncated field')
  await choose('section[aria-labelledby=audio-specific-config] .aac-lab > label select', 'eld')
  await check(`${content('audio-specific-config', '39 · ER AAC-ELD')} && ${content('audio-specific-config', 'Only the ELD frame length flag is read')}`, 'escaped ELD configuration shows its support boundary')

  await enter('.audio-chapter-links a[href$="#adts-header"]')
  await check(`${focus('adts-header')} && ${content('adts-header', '162 bytes per frame')}`, 'ADTS deep link exposes the observed first frame header')
  await choose('section[aria-labelledby=adts-header] .aac-lab > label select', 'multicrc')
  await check(`${content('adts-header', 'Raw block 2 [15, 17), CRC [17, 19)')} && ${content('adts-header', 'unverified')}`,
    'a protected multiblock header has distinct header and raw block CRC locations')
  await choose('section[aria-labelledby=adts-header] .aac-lab > label:nth-of-type(2) select', 'frame')
  await check(content('adts-header', 'Expected 19 bytes from aac_frame_length, received 11'), 'complete-frame mode checks declared length')

  await enter('.audio-chapter-links a[href$="#overlap-and-trim"]')
  await check(focus('overlap-and-trim'), 'navigation focuses the trace')
  for (let i = 0; i < 4; i++) {
    await enter('section[aria-labelledby=overlap-and-trim] .audio-trace-controls button:nth-child(2)')
  }
  await check(`${content('overlap-and-trim', 'Apply presentation trim')} && ${content('overlap-and-trim', '2400 sample frames or 50.000 ms')} &&
    !!${section('overlap-and-trim')}?.querySelector('.audio-trace-controls button:nth-child(2):disabled')`,
  'keyboard steps reach trimmed presentation and terminate the trace')
  await choose('section[aria-labelledby=overlap-and-trim] .aac-short-controls label:nth-of-type(2) select', 'none')
  await check(content('overlap-and-trim', '4096 sample frames or 85.333 ms'), 'dropping trim changes the retained interval')
  await enter('section[aria-labelledby=overlap-and-trim] .audio-trace-controls button:last-child')
  await check(`!!${section('overlap-and-trim')}?.querySelector('.audio-trace-controls button:first-child:disabled') && ${content('overlap-and-trim', '2400 sample frames or 50.000 ms')}`, 'trace reset restores stage and trim policy')

  await enter('.audio-chapter-links a[href$="#local-adts"]')
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: 'section[aria-labelledby=local-adts] input[type=file]' })
  await send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(new URL('./fixtures/aac-lc-48k.aac', import.meta.url))] })
  await check(content('local-adts', '4 frames · stop offset 348 B · 28 header bytes read'), 'local fixture scan reads four headers and follows all declared frame offsets')
  await choose('section[aria-labelledby=local-adts] select', '3')
  await check(content('local-adts', '[334, 348) bytes'), 'frame selection exposes the final byte range')
  const fixtureBytes = [255, 241, 76, 128, 1, 31, 252, 0]
  const delayed = await evaluate(`(() => {
    const field = ${section('local-adts')}.querySelector('input');
    const nativeArrayBuffer = Blob.prototype.arrayBuffer;
    let release;
    function setFile(bytes, name) {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(bytes)], name, { type: 'audio/aac' }));
      field.files = transfer.files;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    Blob.prototype.arrayBuffer = function () {
      return new Promise((resolve) => {
        release = () => resolve(nativeArrayBuffer.call(this));
      });
    };
    try {
      setFile(${JSON.stringify(fixtureBytes)}, 'superseded.aac');
      setFile([255], 'replacement.aac');
    } finally {
      Blob.prototype.arrayBuffer = nativeArrayBuffer;
      release?.();
    }
    return !!release;
  })()`)
  assert.equal(delayed, true, 'the superseded file began an asynchronous read')
  await check(`${content('local-adts', 'replacement.aac')} && ${content('local-adts', 'Truncated ADTS header')} &&
    !${content('local-adts', 'superseded.aac')} && !${section('local-adts')}.querySelector('select')`,
  'a replacement clears the selected record and supersedes the in-flight scan')

  await type('#audio-reference-search', 'inspect an ADTS file locally')
  await enter('.audio-search-results a[href$="#local-adts"]')
  await check(focus('local-adts'), 'global search opens the local ADTS inspector')
  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement?.textContent === 'Audio Codec Encyclopedia'`, 'the previous chapter opens and focuses its heading')
  await evaluate('history.back()')
  await check(focus('local-adts'), 'history restores the local inspector anchor')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await navigate('framing')
  await check(`innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    document.getElementById('framing').getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`,
  '390 px layout contains the tables and clears the sticky navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links a[href$="#practice"]')
  await check(focus('practice'), 'keyboard navigation on mobile reaches the exercise')
  await enter('.audio-exercise summary')
  await check(`document.querySelector('.audio-exercise[open]')?.textContent.includes('672 remain as padding')`, 'the exercise reveals the exact sample counts')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  close()
}
