import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5190'
const page = await connectAudioBrowser()
const { send, evaluate, check, enter, runtimeErrors } = page
const route = '/audio/fragmented-mp4-and-cmaf-audio'
const text = (selector, value) => `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(value)})`

async function update(selector, value) {
  await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    const isSelect = element instanceof HTMLSelectElement
    Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(element, ${JSON.stringify(value)})
    element.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }))
  })()`)
}

async function file(selector, name) {
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
  await send('DOM.setFileInputFiles', { nodeId, files: [path] })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 920, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await check('location.href === "about:blank"', 'isolated browser page')
  runtimeErrors.length = 0
  await send('Page.navigate', { url: `${app}/#${route}#fragment-timeline` })
  await check('document.activeElement.id === "fragment-timeline"', 'fragment editor deep link focuses the section')
  const timeline = 'section[aria-labelledby="fragment-timeline"]'
  const selection = '[data-fragment-selection]'
  await check(`${text(selection, 'DTS 96000 · PTS 95992 · duration 1024 ticks (trun)')} && ${text(selection, 'bytes [1240, 1432)')}`, 'explicit sample values resolve signed PTS and byte range')
  await update(`${timeline} label:first-child input`, '9007199254740993')
  await check(text(selection, 'DTS 9007199254740993'), 'timeline preserves decode position above Number precision')
  await update(`${timeline} select`, '2')
  await check(`${text(selection, 'duration 960 ticks (tfhd)')} && ${text(selection, 'previous run end')}`, 'run 2 inherits duration and continues after run 1')
  await enter(`${timeline} button`)
  await check(text(selection, 'DTS 96000'), 'keyboard reset restores first sample and default decode time')
  const continuity = 'section[aria-labelledby="fragment-continuity"]'
  await update(`${continuity} select`, 'missing')
  await check(text(continuity, '1024gapsequence gap'), 'missing fragment reports both a sequence fault and decode gap')
  await update(`${continuity} select`, 'offset')
  await check(text(continuity + ' output', 'mdat'), 'wrong offset shows payload validation')
  await update(`${continuity} select`, 'discontinuity')
  await check(text(continuity + ' tbody tr:last-child', 'new timeline'), 'discontinuity starts a new timeline')
  const local = 'section[aria-labelledby="local-fragment-inspection"]'
  await file(`${local} input[type=file]:first-of-type`, 'fragmented-audio.mp4')
  const localSelection = '[data-local-fragment-selection]'
  await check(`${text(local, '3 movie fragments · 2 initialized tracks')} && ${text(localSelection, 'bytes [1448, 1578)')}`, 'whole fixture matches ffprobe packet position and track count')
  await file(`${local} label:first-child input`, 'fragmented-audio-media.m4s')
  await check(text(local, '0 initialized tracks'), 'separate media shows its initialization requirements')
  await file(`${local} label:nth-child(2) input`, 'fragmented-audio-init.mp4')
  await check(text(localSelection, 'bytes [240, 370)'), 'attached initialization resolves media-relative byte range')
  await file(`${local} label:first-child input`, 'aac-lc-48k.aac')
  await check(`!document.querySelector('${localSelection}') && ${text(local, 'box')}`, 'malformed replacement clears previous resolution and reports failure')
  await update('#audio-reference-search', 'fragment continuity')
  await check('!!document.querySelector(\'.audio-search-results a[href$="#fragment-continuity"]\')', 'reference search indexes continuity')
  await enter('.audio-search-results a[href$="#fragment-continuity"]')
  await check('document.activeElement.id === "fragment-continuity"', 'keyboard search result focuses continuity')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await check('document.documentElement.scrollWidth <= 391', '390 px reduced-motion layout fits the chapter')
  assert.deepEqual(runtimeErrors, [])
} finally {
  page.close()
}
