// Run against a local Vite server and headless Chrome CDP.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5188'
const route = '/audio/audio-inside-iso-bmff-and-mp4'
const section = 'section[aria-labelledby="local-mp4"]'
const lab = `${section} .audio-mp4-lab`
const picker = `${lab} input[type=file]`
const sample = `${lab} input[type=number]`
const preview = `${lab} .audio-mp4-payload-preview`
const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const includes = (selector, text) => `${find(selector)}?.textContent.includes(${JSON.stringify(text)})`
const content = (text) => includes(lab, text)
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url)
const { send, evaluate, check, enter, press, runtimeErrors, close } = await connectAudioBrowser()

async function loadFixture(name) {
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: picker })
  assert.ok(nodeId, 'local MP4 file picker exists')
  await send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(fixture(name))] })
}

async function selectSample(number) {
  await evaluate(`(() => {
    const input = ${find(sample)};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(String(number))});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated blank page before running the local inspector')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#${route}#local-mp4` })
  await check(`document.activeElement?.id === 'local-mp4' && ${content('Choose a file')}`, 'deep link focuses the local file inspector')
  await loadFixture('mp4-aac-48k.m4a')
  await check(`${content('mp4-aac-48k.m4a · Metadata read')} && ${content('3840 movie ticks after edit mapping')} &&
    ${content('5120 media ticks from stts')} && ${content('AAC-LC · core object type 2')}`, 'real AAC file shows parsed codec configuration and separate media and edited clocks')
  await enter(`${lab} details > summary`)
  await check(`${find(`${lab} details`)}.open && ${includes(`${lab} .audio-mp4-local-box-list`, '"mdat" · [811, 1366) B')}`,
    'keyboard opens the parsed box tree with the exact mdat box bounds')
  await check(`${content('[819, 962) B · 143 B')} && ${content('DTS 0 · PTS 0 · duration 1024 media ticks')} &&
    ${content('No presented interval')} && !${find(preview)} && !!${find(`${lab} svg[aria-label*="819, 1366"]`)}`,
    'first sample shows exact byte bounds, media time and the edit exclusion before any preview')
  await enter(`${lab} [aria-label="Derived local sample"] button`)
  await check(includes(preview, 'Encoded payload prefix [819, 883) B · 64 B'), 'keyboard requests only the first 64 payload bytes')
  const aac = await readFile(fixture('mp4-aac-48k.m4a'))
  const expectedPrefix = [...aac.subarray(819, 883)].map((byte) => byte.toString(16).padStart(2, '0')).join(' ')
  assert.equal(await evaluate(`${find(`${preview} code`)}.textContent`), expectedPrefix)
  await selectSample(5)
  await check(`${content('[1228, 1366) B · 138 B')} && ${content('[3072, 3840) movie ticks')} && !${find(preview)}`,
    'fifth sample shows the truncated presentation and clears the old preview')
  await selectSample(6)
  await check(`${content('Enter a sample number from 1 to 5.')} && !${find(`${lab} [aria-label="Derived local sample"]`)}`,
    'out-of-range sample hides the derived facts and preview action')

  await loadFixture('mp4-multitrack.mp4')
  await check(`${content('Track 1 · vide · Audio indexing skipped')} && ${content('Track 2 · soun · Audio')} &&
    ${content('Track 3 · soun · Audio')} && ${content('44,100 ticks/s')} && ${content('[2092, 2239) B · 147 B')} &&
    ${find(sample)}.value === '1'`, 'replacement resets the sample and indexes AAC while reporting the video and second audio tracks')
  await selectSample(4)
  await evaluate(`${find(`${lab} select`)}.focus()`)
  await press('ArrowDown', 'ArrowDown', 40)
  await check(`${content('Pre-skip 312 samples at 48,000 Hz')} && ${content('6 indexed samples')} &&
    ${content('Derived sample 1')} && ${content('[2239, 2321) B · 82 B')}`, 'keyboard switch resets the sample and changes the selected codec, rate and byte range')

  // Complete the delayed read after a fast malformed replacement has rendered.
  await evaluate(`(() => {
    const input = ${find(picker)};
    const original = Blob.prototype.arrayBuffer;
    window.installTestMp4 = (name, bytes) => {
      const files = new DataTransfer();
      files.items.add(new File([Uint8Array.from(bytes)], name));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    Blob.prototype.arrayBuffer = function () {
      return new Promise((resolve) => {
        window.releaseMp4Read = () => original.call(this).then(resolve);
      });
    };
    window.restoreMp4Reads = () => { Blob.prototype.arrayBuffer = original; };
    window.installTestMp4('delayed.m4a', ${JSON.stringify([...aac])});
  })()`)
  await check(`typeof window.releaseMp4Read === 'function' && ${content('delayed.m4a · Reading MP4 metadata')}`, 'fixture replacement starts a pending metadata read')
  await evaluate(`window.restoreMp4Reads(); window.installTestMp4('broken.mp4', [0, 0, 0, 16, 109, 111, 111, 118]);`)
  await check(`${content('broken.mp4 · Truncated')} && ${content('beyond the file')}`, 'truncated replacement reports the bounded parse error')
  await evaluate('window.releaseMp4Read().then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))')
  await check(`${content('broken.mp4 · Truncated')} && !${content('delayed.m4a')} && !${find(sample)} && !${find(preview)}`,
    'completing the replaced metadata read leaves the current error and no stale sample')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await loadFixture('mp4-aac-48k.m4a')
  await check(`${content('Metadata read')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    ${find(`${lab} svg`)}.getBoundingClientRect().width < innerWidth`, 'a valid upload recovers from failure and fits the 390 px reduced-motion layout')
  await enter(`${lab} button`)
  await check(`${content('Choose a file')} && ${find(picker)}.files.length === 0 && !${find(sample)} && !${find(preview)}`,
    'keyboard clear resets the file picker, metadata and preview')
  assert.deepEqual(runtimeErrors.map(({ exception, text }) => exception?.description?.split('\n')[0] ?? text), [])
} finally {
  close()
}
