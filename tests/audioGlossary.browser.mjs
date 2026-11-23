import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5202'
const route = '#/audio/audio-glossary-formulas-and-calculators'
const { send, evaluate, check, enter, runtimeErrors, close } = await connectAudioBrowser()

async function type(selector, value) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); document.activeElement.select()`)
  await send('Input.insertText', { text: value })
}

const active = (id) => `document.activeElement?.id === ${JSON.stringify(id)}`
const search = '#audio-reference-search'
const result = (id) => `.audio-search-results a[href$="#${id}"]`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${app}/${route}#audio-unit-disambiguation` })
  await check(`${active('audio-unit-disambiguation')} && [...document.querySelectorAll('.audio-glossary-disambiguation dt')].map(x=>x.textContent).join('|') === 'Sample|Frame|Packet|Channel|Chunk|Duration|Clock|Buffer'`,
    'direct link focuses eight disambiguated units')
  await enter('.audio-glossary-disambiguation a[href$="#term-chunk"]')
  await check(`${active('term-chunk')} && document.activeElement.closest('section').innerText.includes('EncodedAudioChunk')`,
    'keyboard opens a stable term link with distinct chunk meanings')
  await enter('#term-chunk ~ p a[href$="#term-sample-table"]')
  await check(active('term-sample-table'), 'related term jumps to and focuses the MP4 sample table entry')

  await type('.audio-glossary-filters input', 'two nonexistent terms')
  await check(`document.querySelector('#audio-glossary + * ~ [role=status]').textContent === '0 terms'`, 'the combined local search handles zero results')
  await type('.audio-glossary-filters input', 'time-domain aliasing cancellation')
  await check(`document.querySelector('.audio-glossary-entry h3').id === 'term-mdct' && document.querySelectorAll('.audio-glossary-entry h3').length === 1`,
    'local alias search finds MDCT')
  await evaluate(`const topic = document.querySelector('.audio-glossary-filters select'); topic.value = 'Coding'; topic.dispatchEvent(new Event('change', { bubbles: true }))`)
  await enter('.audio-glossary-letters button:nth-child(2)')
  await check(`!document.querySelector('.audio-glossary-entry h3')`, 'first-letter and topic filters combine with search')
  await enter('.audio-glossary-letters button:first-child')
  await check(`document.querySelector('.audio-glossary-entry h3').id === 'term-mdct'`, 'keyboard removes just the letter filter')

  await type(search, 'time-domain aliasing cancellation')
  await check(`document.querySelector(${JSON.stringify(result('term-mdct'))})?.nextElementSibling.textContent.includes('Glossary')`,
    'global search identifies term aliases as glossary results')
  await enter(result('term-mdct'))
  await check(`${active('term-mdct')} && document.querySelectorAll('.audio-glossary-entry h3').length >= 60`,
    'global term navigation clears local filters and focuses its exact heading')

  await type(search, 'matrix calculator')
  await check(`document.querySelector(${JSON.stringify(result('mixing-matrix'))})?.nextElementSibling.textContent.includes('Formula')`,
    'global search identifies the specialist mixing formula')
  await enter(result('mixing-matrix'))
  await check(`${active('mixing-matrix')} && !!document.querySelector('#mixing-matrix ~ * input')`,
    'mixing result opens the editable original calculator')
  await send('Page.navigate', { url: `${app}/${route}#audio-calculator-index` })
  await check(`${active('audio-calculator-index')} && document.querySelectorAll('.audio-calculator-group h4 a').length === 20`,
    'calculator index has 20 worked references at one deep link')
  await enter('.audio-calculator-group a[href$="#codec-cadence"]')
  const cadence = `document.querySelector('section[aria-labelledby=codec-cadence] [role=status]')?.textContent`
  await check(`${active('codec-cadence')} && ${cadence}.includes('375/4 units') && ${cadence}.includes('94 units')`,
    'live AAC count shows 93.75 exact, 94 rounded')
  await type('section[aria-labelledby=codec-cadence] input', '960')
  await check(`${cadence}.includes('20 ms') && ${cadence}.includes('100 units') && ${cadence}.includes('Endpoint error0 s')`,
    'live 20 ms Opus example produces 100 exact and rounded units over two seconds')

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: `${app}/${route}#term-channel-layout` })
  await check(`${active('term-channel-layout')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth &&
    document.activeElement.getBoundingClientRect().top >= document.querySelector('.audio-sidebar').getBoundingClientRect().bottom`,
    '390 px reduced-motion layout keeps glossary heading below the sticky navigation')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links a[href$="#audio-calculator-index"]')
  await check(`${active('audio-calculator-index')} && document.querySelector('.audio-sidebar-toggle').getAttribute('aria-expanded') === 'false'`,
    'mobile keyboard navigation finds the calculator index and closes the menu')
  assert.deepEqual(runtimeErrors, [])
} finally {
  try {
    await send('Emulation.clearDeviceMetricsOverride')
    await send('Emulation.setEmulatedMedia', { features: [] })
  } finally {
    close()
  }
}
