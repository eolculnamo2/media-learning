import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'
import { audioChapters } from '../src/components/audio/referenceIndex.ts'
import { calculatorGroups, audioFormulaSearchRecords } from '../src/components/audio/audioFormulaIndex.ts'
import { glossarySearchRecords } from '../src/components/audio/audioGlossaryIndex.ts'
import { audioCodecSearchRecords } from '../src/components/audio/audioCodecIndex.ts'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5202'
const page = await connectAudioBrowser()
const { send, evaluate, check, runtimeErrors, networkRequests } = page
const literal = JSON.stringify
const pages = new Map()
const destinations = new Set()
const externalLinks = new Map()

async function navigate(route) {
  await send('Page.navigate', { url: `${app}/#${route}` })
}

async function file(selector, name) {
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
  assert.ok(nodeId, selector)
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
  await send('DOM.setFileInputFiles', { nodeId, files: [path] })
}

async function waitFor(expression, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate(expression)) return
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.fail(label)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })

  assert.equal(audioChapters.length, 29)
  const overflow = []
  for (const { slug, title, sections } of audioChapters) {
    const route = `/audio/${slug}`
    await navigate(route)
    await waitFor(`document.querySelector('.audio-chapter h1')?.textContent === ${literal(title)} &&
      document.activeElement === document.querySelector('.audio-chapter h1')`, title)
    const dom = await evaluate(`(() => {
      const chapter = document.querySelector('.audio-chapter')
      return {
        ids: [...chapter.querySelectorAll('[id]')].map(x => x.id),
        links: [...chapter.querySelectorAll('a[href^="#/audio/"]')].map(x => x.hash.slice(1)),
        sources: [...chapter.querySelectorAll('a[href^="https:"]')].map(x => x.href),
        width: document.documentElement.scrollWidth,
        scrollport: document.querySelector('.audio-reading').clientWidth,
        widgets: chapter.querySelectorAll('svg,canvas,form,button,input,select,textarea').length,
      }
    })()`)
    for (const { id } of sections) assert.ok(dom.ids.includes(id), `${route}#${id}`)
    assert.equal(new Set(dom.ids).size, dom.ids.length, `unique IDs in ${title}`)
    assert.ok(dom.widgets > 0, `interactive content in ${title}`)
    if (dom.width > 391) overflow.push([title, dom.width, dom.scrollport])
    pages.set(route, new Set(dom.ids))
    dom.links.forEach(link => destinations.add(link))
    externalLinks.set(slug, new Set(dom.sources))
  }
  assert.deepEqual(overflow, [], 'all chapter pages fit 390 px in reduced motion')
  console.log('PASS: 29 chapters render at 390 px in reduced motion with interactive content and all registered section anchors')

  for (const { chapterSlug, anchor } of [...glossarySearchRecords, ...audioFormulaSearchRecords, ...audioCodecSearchRecords,
    ...calculatorGroups.flatMap(group => Array.from(group.entries))]) {
    destinations.add(`/audio/${chapterSlug}#${anchor}`)
  }
  for (const { chapterSlug, anchor } of audioCodecSearchRecords) {
    const route = `/audio/${chapterSlug}`
    await navigate(`${route}#${anchor}`)
    await waitFor(`document.activeElement.id === ${literal(anchor)}`, `dynamic codec anchor ${anchor}`)
    pages.get(route).add(anchor)
    const links = await evaluate(`[...document.querySelectorAll('.audio-codec-record a[href^="#/audio/"]')].map(link => link.hash.slice(1))`)
    links.forEach(link => destinations.add(link))
  }
  for (const destination of destinations) {
    const [route, anchor] = destination.split('#')
    const ids = pages.get(route)
    assert.ok(ids, destination)
    if (anchor) assert.ok(ids.has(decodeURIComponent(anchor)), destination)
  }
  console.log(`PASS: ${destinations.size} distinct internal audio destinations resolve, including all glossary, calculator and codec anchors`)

  for (const [slug, hostAndPath] of [
    ['aac-deep-dive', '/standard/76383'],
    ['audio-inside-iso-bmff-and-mp4', '14496-12'],
    ['audio-inside-iso-bmff-and-mp4', '14496-14-2020'],
    ['fragmented-mp4-and-cmaf-audio', '/standard/85623'],
    ['audio-streaming-with-dash-and-hls', '/standard/23009-1'],
    ['opus-deep-dive', '/rfc6716'],
    ['opus-deep-dive', '/rfc7845'],
    ['lossless-audio-compression', '/rfc9639'],
    ['audio-containers-and-bitstreams', '/rfc3533'],
    ['audio-streaming-with-dash-and-hls', '/rfc8216'],
    ['encoder-delay-priming-and-padding', 'developer.apple.com/documentation/quicktime-file-format/'],
    ['audio-streaming-with-dash-and-hls', 'developer.apple.com/documentation/http-live-streaming/'],
    ['ffmpeg-audio-internals', '/FFmpeg/FFmpeg/blob/n9.1/'],
    ['browser-audio-and-web-apis', '/WD-webcodecs-20261119/'],
    ['browser-audio-and-web-apis', '/REC-webaudio-20210617/'],
    ['browser-audio-and-web-apis', '/WD-media-source-2-20261109/'],
    ['audio-quality-and-measurement', '/R-REC-BS.1770-5-202311-I/'],
    ['audio-quality-and-measurement', 'tech.ebu.ch/'],
  ]) {
    assert.ok([...externalLinks.get(slug)].some(url => url.includes(hostAndPath)), `${slug}: ${hostAndPath}`)
  }
  console.log('PASS: published chapter pages link the named ISO, RFC, Apple, FFmpeg, W3C, ITU and EBU sources')

  const localRoutes = [
    ['aac-deep-dive', 'local-adts', 'aac-lc-48k.aac', 'Complete boundary scan', 'Stopped on invalid framing'],
    ['opus-deep-dive', 'ogg-packet-lacing', 'opus-mono-48k.opus', '504 bytes read', 'Missing OggS capture pattern'],
    ['audio-containers-and-bitstreams', 'local-ogg-opus', 'opus-mono-48k.opus', '504 bytes read', 'Missing OggS capture pattern'],
    ['audio-containers-and-bitstreams', 'local-wav', 'wave-extensible-51.wav', 'Complete', 'Invalid'],
    ['audio-inside-iso-bmff-and-mp4', 'local-mp4', 'mp4-aac-48k.m4a', 'Metadata read', 'beyond the file'],
    ['fragmented-mp4-and-cmaf-audio', 'local-fragment-inspection', 'fragmented-audio.mp4', '3 movie fragments', 'beyond the file'],
  ]
  for (const [slug, anchor, fixture, good, error] of localRoutes) {
    const section = `section[aria-labelledby="${anchor}"]`
    const input = `${section} input[type=file]`
    const body = `document.querySelector(${literal(section + ' [role=status], ' + section + ' output')})?.innerText ?? ''`
    await navigate(`/audio/${slug}#${anchor}`)
    await waitFor(`document.activeElement.id === ${literal(anchor)} && !!document.querySelector(${literal(input)})`, anchor)
    const firstRequest = networkRequests.length
    await evaluate(`(() => {
      const original = Blob.prototype.arrayBuffer
      const slice = Blob.prototype.slice
      window.localReadRanges = []
      window.delayLocalRead = false
      window.pendingLocalRead = null
      Blob.prototype.slice = function(start, end, ...other) {
        const result = slice.call(this, start, end, ...other)
        Object.defineProperty(result, 'testByteRange', { value: [start, end, this.size] })
        return result
      }
      Blob.prototype.arrayBuffer = function() {
        if (!this.testByteRange) throw new Error('Local inspector attempted an unsliced read')
        window.localReadRanges.push(this.testByteRange)
        if (!window.delayLocalRead) return original.call(this)
        window.delayLocalRead = false
        return new Promise(resolve => { window.pendingLocalRead = () => resolve(original.call(this)) })
      }
      window.restoreLocalReader = () => {
        Blob.prototype.arrayBuffer = original
        Blob.prototype.slice = slice
      }
    })()`)
    try {
      await evaluate(`document.querySelector(${literal(input)}).addEventListener('change', event => {
        window.originalLocalFile = event.target.files[0]
      }, { capture: true, once: true })`)
      await file(input, fixture)
      await waitFor(`(${body}).includes(${literal(good)})`, `${anchor} valid fixture`)
      const ranges = await evaluate('window.localReadRanges')
      assert.ok(ranges.length > 0 && ranges.every(([start, end, size]) =>
        Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start && end <= size), `${anchor} bounded reads`)

      await evaluate(`(() => {
        window.delayLocalRead = true
        const control = document.querySelector(${literal(input)})
        const transfer = new DataTransfer()
        transfer.items.add(new File([window.originalLocalFile], 'pending-' + window.originalLocalFile.name))
        control.files = transfer.files
        control.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
      await waitFor('typeof window.pendingLocalRead === "function"', `${anchor} delayed read entered`)
      if (fixture.endsWith('.mp4') || fixture.endsWith('.m4a')) {
        await evaluate(`(() => {
          const control = document.querySelector(${literal(input)})
          const transfer = new DataTransfer()
          transfer.items.add(new File([Uint8Array.of(0, 0, 0, 16, 109, 111, 111, 118)], 'truncated.mp4'))
          control.files = transfer.files
          control.dispatchEvent(new Event('change', { bubbles: true }))
        })()`)
      } else {
        await file(input, fixture === 'aac-lc-48k.aac' ? 'opus-mono-48k.opus' : 'aac-lc-48k.aac')
      }
      await waitFor(`(${body}).toLowerCase().includes(${literal(error.toLowerCase())}) && !(${body}).includes(${literal(good)})`, `${anchor} malformed fixture`)
      await evaluate('window.pendingLocalRead(); delete window.pendingLocalRead')
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
      assert.ok(await evaluate(`(${body}).toLowerCase().includes(${literal(error.toLowerCase())}) && !(${body}).includes(${literal(good)})`), `${anchor} stale read discarded`)
      const requests = networkRequests.slice(firstRequest)
      assert.deepEqual(requests, [], `${anchor} file inspection made no network requests`)
      console.log(`PASS: ${anchor} reads a fixture locally, rejects malformed replacement, drops delayed results and sends zero requests`)
    } finally {
      await evaluate('window.restoreLocalReader()')
    }
  }

  for (const route of ['/', '/boxes', '/timeline', '/samples', '/comparison', '/read-path', '/abr-ladder',
    '/buffer-abr', '/vmaf', '/responsibilities', '/dash-fragments', '/browser-dash-mse', '/desktop-player',
    '/codecs', '/webcodecs', '/manifests', '/containers', '/color-science', '/ffmpeg']) {
    await navigate(route)
    await waitFor(`location.hash === ${literal(`#${route}`)} && document.querySelector('.app-shell')?.innerText.length > 200`, `old route ${route}`)
  }
  await navigate('/audio')
  await check('document.querySelector(".audio-chapter h1")?.textContent === "The Audio Universe"', 'the audio index redirects to its original entry chapter')
  assert.deepEqual(runtimeErrors, [])
  console.log('PASS: 19 old reference routes and the audio index remain reachable; no browser program exceptions')
} finally {
  page.close()
}
