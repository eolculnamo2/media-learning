// Run against Vite and headless Chrome CDP, as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/audio-codec-encyclopedia'
const { send, evaluate, check, enter, runtimeErrors, close } = await connectAudioBrowser()
const el = (id) => `document.getElementById(${JSON.stringify(id)})`
const focus = (id) => `document.activeElement?.id === ${JSON.stringify(id)}`
const count = (value) => `${el('codec-directory-count')}?.textContent === '${value} codec match${value === 1 ? '' : 'es'}'`
const results = `document.querySelectorAll('.audio-codec-results > li > a')`
const resultNames = (...names) => `JSON.stringify([...${results}].map((link) => link.textContent)) === ${JSON.stringify(JSON.stringify(names))}`
const chapterLink = `.audio-chapter-links a[href="#${route}"]`

async function choose(id, value) {
  await evaluate(`(() => {
    const field = ${el(id)};
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function search(id, text) {
  await evaluate(`${el(id)}.focus(); ${el(id)}.select()`)
  await send('Input.insertText', { text })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1350, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#codec-opus` })
  await check(`${focus('codec-opus')} && ${count(25)} && document.querySelectorAll('.audio-codec-facts dt').length === 17 &&
    !!document.querySelector('.audio-codec-facts a[href*="rfc6716"]')`, 'a fresh Opus deep link focuses its sourced record and exposes all 25 matches')
  await check(`document.querySelector('${chapterLink}')?.getAttribute('aria-current') === 'page'`, 'chapter appears in audio navigation')

  await enter('.audio-chapter-links a[href$="#codec-directory"]')
  await check(focus('codec-directory'), 'keyboard section navigation focuses the directory')
  await choose('codec-directory-scenario', 'archival')
  await choose('codec-directory-family', 'lossless')
  await check(`${count(2)} && ${resultNames('FLAC', 'ALAC')} && !!document.querySelector('.audio-codec-scenario-results a[href*="rfc9639"]')`,
    'archival and lossless filters show two documented candidates')
  await enter('section[aria-labelledby=codec-directory] a[href$="#codec-compare"]')
  await check(`${focus('codec-compare')} && ${el('codec-compare-left')}?.value === 'flac' && ${el('codec-compare-right')}?.value === 'alac'`,
    'comparison picks two distinct filtered candidates')
  await choose('codec-compare-view', 'delivery')
  await check(`document.querySelector('.audio-codec-table caption')?.textContent === 'Bitrate, delay and delivery' &&
    document.querySelector('.audio-codec-table tbody th')?.textContent === 'Payload bitrate'`, 'comparison changes the field group and column content')
  await enter('.audio-codec-table a[href$="#codec-alac"]')
  await check(`${focus('codec-alac')} && document.querySelector('.audio-codec-facts')?.textContent.includes('magic cookie')`,
    'a comparison column links to the complete ALAC record')
  await evaluate('history.back()')
  await check(focus('codec-compare'), 'browser back restores the comparison focus')

  await search('codec-directory-query', 'magic cookie')
  await check(`${count(1)} && ${resultNames('ALAC')} && document.querySelector('section[aria-labelledby=codec-compare] [role=status]')?.textContent.includes('two codec matches')`,
    'alias search yields one record and explains the unavailable comparison')
  await search('codec-directory-query', 'missing-codec-alias')
  await check(count(0), 'the directory reports an empty result')
  await choose('codec-directory-scenario', '')
  await choose('codec-directory-family', '')
  await search('codec-directory-query', 'mp4a.40.42')
  await check(`${count(1)} && ${resultNames('xHE-AAC / USAC')}`, 'a complete codec identifier matches its exact record')

  await search('audio-reference-search', 'mp4a.40.2')
  await check(`document.querySelector('.audio-search-status')?.textContent === '1 result' &&
    document.querySelector('.audio-search-results a')?.textContent === 'AAC-LC'`, 'global audio search resolves the AAC-LC identifier')
  await enter('.audio-search-results a')
  await check(focus('codec-aac-lc'), 'global audio search can open a codec record with keyboard focus')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#codec-compare` })
  await check(`${focus('codec-compare')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    document.querySelector('.audio-codec-table').getBoundingClientRect().right <= innerWidth &&
    ${el('codec-compare')}.getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`,
    '390 px layout contains the comparison and clears the sticky mobile navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links a[href$="#practice"]')
  await check(focus('practice'), 'mobile navigation reaches the prediction exercise')
  await enter('.audio-exercise summary')
  await check(`document.querySelector('.audio-exercise[open]')?.textContent.includes('96 kb/s')`, 'keyboard reveals the worked packet-rate calculation')

  await send('Page.navigate', { url: `${app}/#/codecs` })
  const videoCrossLink = `.codecs-page a[href="#${route}"]`
  await check(`!!document.querySelector('${videoCrossLink}')`, 'the existing video codec reference links to the audio encyclopedia')
  await enter(videoCrossLink)
  await check(`document.activeElement?.textContent === 'Audio Codec Encyclopedia'`, 'the cross-reference opens the audio encyclopedia')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  close()
}
