import { useState } from 'react'
import { inspectPcmWord, pcmValueToWord, pcmWordFromBytes } from './pcmModel'
import type { SampleFormat } from './pcmModel'

const formats = [
  { label: 'Unsigned 8-bit', kind: 'unsigned', storageBits: 8, validBits: 8, example: '128' },
  { label: 'Signed 16-bit', kind: 'signed', storageBits: 16, validBits: 16, example: '-16384' },
  { label: 'Signed 24-bit packed', kind: 'signed', storageBits: 24, validBits: 24, example: '-4194304' },
  { label: 'Signed 24 valid bits in 32', kind: 'signed', storageBits: 32, validBits: 24, example: '-4194304' },
  { label: 'Signed 32-bit', kind: 'signed', storageBits: 32, validBits: 32, example: '-1073741824' },
  { label: 'IEEE 754 Float32', kind: 'float', storageBits: 32, example: '-0.5' },
  { label: 'IEEE 754 Float64', kind: 'float', storageBits: 64, example: '-0.5' },
] as const satisfies readonly (SampleFormat & { label: string; example: string })[]

const encodings = ['Decimal value', 'Hex word', 'Binary word', 'Little-endian bytes', 'Big-endian bytes'] as const
type Encoding = typeof encodings[number]

const byteHex = (byte: number) => byte.toString(16).toUpperCase().padStart(2, '0')
const hexBytes = (bytes: Uint8Array) => Array.from(bytes, byteHex).join(' ')
const decimalValue = (value: number) => Object.is(value, -0) ? '−0' : String(value)

function parsePcmInput(text: string, encoding: Encoding, format: SampleFormat) {
  const input = text.trim()
  if (encoding === 'Decimal value') {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(input)) throw new RangeError('Enter a decimal value such as −0.5 (use the minus key)')
    return pcmValueToWord(Number(input), format)
  }
  if (encoding === 'Hex word') {
    if (!/^(?:0x)?[\da-f]+$/i.test(input)) throw new RangeError('Enter hexadecimal digits, optionally starting with 0x')
    return BigInt(`0x${input.replace(/^0x/i, '')}`)
  }
  if (encoding === 'Binary word') {
    const bits = input.replace(/\s/g, '').replace(/^0b/i, '')
    if (!/^[01]+$/.test(bits)) throw new RangeError('Enter binary digits, optionally starting with 0b')
    return BigInt(`0b${bits}`)
  }
  if (!/^[\da-f]{2}(?:\s+[\da-f]{2})*$/i.test(input)) throw new RangeError('Enter space-separated two-digit hex bytes')
  const bytes = Uint8Array.from(input.split(/\s+/), (byte) => Number.parseInt(byte, 16))
  return pcmWordFromBytes(bytes, format, encoding === 'Little-endian bytes' ? 'little' : 'big')
}

function inspectInput(text: string, encoding: Encoding, format: SampleFormat) {
  try {
    const word = parsePcmInput(text, encoding, format)
    const decoded = inspectPcmWord(word, format)
    const hex = word.toString(16).toUpperCase().padStart(format.storageBits / 4, '0')
    const binary = word.toString(2).padStart(format.storageBits, '0').match(/.{8}/g)?.join(' ') ?? ''
    return {
      decoded,
      views: {
        'Decimal value': decimalValue(decoded.value),
        'Hex word': `0x${hex}`,
        'Binary word': binary,
        'Little-endian bytes': hexBytes(decoded.littleEndian),
        'Big-endian bytes': hexBytes(decoded.bigEndian),
      },
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Invalid PCM value' }
  }
}

export function PcmInspector() {
  const [formatIndex, setFormatIndex] = useState(1)
  const [encoding, setEncoding] = useState<Encoding>('Decimal value')
  const [text, setText] = useState<string>(formats[1].example)
  const format = formats[formatIndex]
  const result = inspectInput(text, encoding, format)
  const resetInput = (index: number) => {
    setFormatIndex(index)
    setEncoding('Decimal value')
    setText(formats[index].example)
  }

  return (
    <div className="audio-lab audio-pcm-lab">
      <div className="audio-pcm-controls">
        <label>PCM sample format
          <select value={formatIndex} onChange={(event) => resetInput(Number(event.target.value))}>
            {formats.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </label>
        <label>Input representation
          <select value={encoding} onChange={(event) => {
            const next = encodings[event.target.selectedIndex]
            setEncoding(next)
            if (result.views) {
              setText(next === 'Decimal value'
                ? Number.isFinite(result.decoded.value) ? result.views[next].replace('−', '-') : ''
                : result.views[next])
            }
          }}>
            {encodings.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>PCM value
          <input type="text" value={text} maxLength={96} spellCheck={false} autoComplete="off"
            aria-invalid={Boolean(result.error)} aria-describedby={result.error ? 'pcm-input-error' : undefined}
            onChange={(event) => setText(event.target.value)} />
        </label>
      </div>
      <div className="audio-pcm-actions">
        <button type="button" onClick={() => resetInput(formatIndex)}>Restore format example</button>
      </div>
      {result.views ? (
        <div className="audio-pcm-values">
          <dl className="audio-math">
            {encodings.map((name) => <div key={name}><dt>{name}</dt><dd><code>{result.views[name]}</code></dd></div>)}
            <div>
              <dt>Signed two’s-complement reading</dt>
              <dd>{result.decoded.signedValue === undefined ? 'IEEE 754 sign, exponent and fraction' : result.decoded.signedValue}</dd>
            </div>
            <div>
              <dt>Normalized amplitude</dt>
              <dd>{Number.isFinite(result.decoded.normalized) ? decimalValue(result.decoded.normalized) : 'Non-finite float code'}</dd>
            </div>
            <div>
              <dt>Storage and precision</dt>
              <dd>{format.storageBits} storage bits · {format.kind === 'float'
                ? `${format.storageBits === 32 ? 24 : 53} significand bits for normal values`
                : `${format.validBits} valid bits`}</dd>
            </div>
          </dl>
          {result.decoded.padding !== 0n && <p role="status">Low padding bits are nonzero. The amplitude uses the high valid bits.</p>}
        </div>
      ) : <p id="pcm-input-error" className="audio-pcm-values" role="status">{result.error}</p>}
    </div>
  )
}
