// Run a Vite server and headless Chrome as in tests/audioUniverse.browser.mjs.
import assert from 'node:assert/strict'
import { connectAudioBrowser } from './audioBrowser.mjs'

const app = process.env.APP_URL ?? 'http://127.0.0.1:5178'
const route = '/audio/digital-audio-and-pcm'
const { send, evaluate, check, press, enter, runtimeErrors, close } = await connectAudioBrowser()
const active = (id) => `document.activeElement.id === '${id}'`
const caption = `document.querySelector('section[aria-labelledby=adc-simulator] figcaption')?.textContent`
const output = `document.querySelector('section[aria-labelledby=adc-simulator] output')?.textContent`
const inspector = `document.querySelector('section[aria-labelledby=pcm-inspector] .audio-pcm-values')?.textContent`
const select = (selector, value) => evaluate(`(() => {
  const control = document.querySelector(${JSON.stringify(selector)})
  control.value = ${JSON.stringify(value)}
  control.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
const replaceInput = async (selector, text) => {
  await evaluate(`(() => {
    const control = document.querySelector(${JSON.stringify(selector)})
    control.focus()
    control.select()
  })()`)
  await send('Input.insertText', { text })
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url: `${app}/#${route}#adc-simulator` })
  await check(`${active('adc-simulator')} && document.querySelectorAll('.audio-adc-quantized').length === 25`, 'direct ADC link focuses the heading and plots 25 sample instants')
  await check(`${output}.includes('measured 0.8000 · code 6 · quantized 0.7500')`, 'default 4-bit quantizer shows measured and quantized values')
  await enter('section[aria-labelledby=adc-simulator] .audio-pcm-actions button:first-child')
  await check(`${caption}.includes('6,000 Hz input and the 2,000 Hz') && !!document.querySelector('.audio-adc-alias')`, 'keyboard preset shows the alias and frequency comparison')
  await evaluate(`document.querySelector('#adc-sample-index').focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`${output}.startsWith('Sample 1 · 0.1250 ms · measured 0.0000 · code 0')`, 'arrow key steps to the next ADC sample')
  await evaluate(`document.querySelector('section[aria-labelledby=adc-simulator] input[type=checkbox]').focus()`)
  await press(' ', 'Space', 32)
  await check(`${caption}.includes('Filter removed 6,000 Hz') && ${caption}.includes('RMS error 0.0000')`, 'keyboard anti-alias switch removes the high tone before measuring')
  await enter('section[aria-labelledby=adc-simulator] .audio-pcm-actions button:last-child')
  const adcSelectors = 'section[aria-labelledby=adc-simulator] .audio-pcm-controls label'
  await select(`${adcSelectors}:nth-child(1) select`, 'two-tone')
  await select(`${adcSelectors}:nth-child(4) select`, '48000')
  await select(`${adcSelectors}:nth-child(5) select`, '8')
  await check(`document.querySelector('${adcSelectors}:nth-child(1) select').value === 'two-tone' && ${caption}.includes('Nyquist 24,000 Hz') && ${output}.includes('code 102')`, 'signal, sample-rate, and bit-depth controls recompute the trace')
  await evaluate(`document.querySelector('section[aria-labelledby=adc-simulator] input[type=range]').focus()`)
  await press('ArrowRight', 'ArrowRight', 39)
  await check(`document.querySelector('section[aria-labelledby=adc-simulator] input[type=range]').value === '1100'`, 'frequency responds to the keyboard')
  await evaluate(`document.querySelector('${adcSelectors}:nth-child(3) input').focus()`)
  await press('End', 'End', 35)
  await check(`${output}.includes('measured 2.0000 · code 127') && ${output}.includes('saturated')`, 'increasing amplitude shows signed saturation')
  await enter('section[aria-labelledby=adc-simulator] .audio-pcm-actions button:last-child')
  await check(`${output}.startsWith('Sample 0 · 0.0000 ms · measured 0.8000 · code 6') && !document.querySelector('.audio-adc-alias')`, 'ADC reset restores all defaults')

  await replaceInput('#audio-reference-search', 'endianness')
  const pcmResult = '.audio-search-results a[href$="#pcm-inspector"]'
  await check(`document.querySelector(${JSON.stringify(pcmResult)})?.textContent === 'PCM word and byte-order inspector'`, 'search finds the PCM inspector by its keyword')
  await enter(pcmResult)
  await check(`${active('pcm-inspector')} && ${inspector}.includes('0xC000')`, 'search opens the inspector and focuses its heading')
  const format = 'section[aria-labelledby=pcm-inspector] label:nth-child(1) select'
  const encoding = 'section[aria-labelledby=pcm-inspector] label:nth-child(2) select'
  const input = 'section[aria-labelledby=pcm-inspector] input[type=text]'
  await select(format, '2')
  await check(`${inspector}.includes('00 00 C0') && ${inspector}.includes('24 storage bits · 24 valid bits')`, 'packed 24-bit displays three bytes')
  await select(format, '3')
  await check(`${inspector}.includes('00 00 00 C0') && ${inspector}.includes('32 storage bits · 24 valid bits')`, 'left-aligned 24-in-32 displays four bytes')
  await select(encoding, 'Big-endian bytes')
  await replaceInput(input, '00 00 00 C0')
  await check(`${inspector}.includes('0x000000C0') && ${inspector}.includes('Low padding bits are nonzero')`, 'wrong byte order decodes zero valid bits and reports the nonzero pad')
  await replaceInput(input, '00 00 C0')
  await check(`document.querySelector('#pcm-input-error')?.textContent.includes('Byte count') && document.querySelector('${input}').getAttribute('aria-invalid') === 'true'`, 'invalid byte count shows a linked validation message')
  await enter('section[aria-labelledby=pcm-inspector] button')
  await check(`${inspector}.includes('0xC0000000') && !document.querySelector('#pcm-input-error')`, 'restore recovers the selected format and its example')
  await select(format, '1')
  await select(encoding, 'Binary word')
  await replaceInput(input, '10000000 00000000')
  await check(`${inspector}.includes('0x8000') && ${inspector}.includes('Normalized amplitude-1')`, 'binary entry decodes the signed minimum')
  await select(encoding, 'Little-endian bytes')
  await check(`document.querySelector('${input}').value === '00 80'`, 'changing encoding preserves the current word')
  await select(format, '5')
  await select(encoding, 'Hex word')
  await replaceInput(input, '7FC01234')
  await check(`${inspector}.includes('NaN') && ${inspector}.includes('Non-finite float code')`, 'raw Float32 NaN keeps its word and reports a non-finite amplitude')

  await enter('.audio-chapter-pager a[rel=prev]')
  await check(`document.activeElement.textContent === 'The Audio Universe'`, 'previous chapter opens The Audio Universe')
  await enter('.audio-chapter-pager a[rel=next]')
  await check(`document.activeElement.textContent === 'Digital Audio and PCM'`, 'next chapter opens Digital Audio and PCM')
  await evaluate('history.back()')
  await check(`document.activeElement.textContent === 'The Audio Universe'`, 'back restores the preceding chapter and focus')
  await evaluate('history.forward()')
  await check(`document.activeElement.textContent === 'Digital Audio and PCM'`, 'forward restores the PCM chapter and focus')

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: `${app}/#${route}#adc-simulator` })
  await check(`${active('adc-simulator')} && innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth && document.querySelector('.audio-adc-scroll').scrollWidth > document.querySelector('.audio-adc-scroll').clientWidth`, '390 px layout confines horizontal scrolling to the ADC chart')
  await enter('.audio-sidebar-toggle')
  await enter('.audio-chapter-links a[href$="#practice"]')
  await check(`${active('practice')} && document.querySelector('.audio-sidebar-toggle').getAttribute('aria-expanded') === 'false'`, 'mobile navigation opens the practice anchor and collapses')
  await enter('section[aria-labelledby=practice] summary')
  await check(`document.querySelector('section[aria-labelledby=practice] details').open`, 'practice answer opens from the keyboard')
  assert.deepEqual(runtimeErrors, [], 'no uncaught browser errors')
} finally {
  close()
}
