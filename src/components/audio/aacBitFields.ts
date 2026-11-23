export interface AacBitField {
  name: string
  start: number
  width: number
  value: number
  bits: string
}

export interface AacIssue {
  kind: 'invalid' | 'unsupported' | 'note'
  message: string
}

export class AacBits {
  readonly fields: AacBitField[] = []
  private bytes: Uint8Array
  private position = 0

  constructor(bytes: Uint8Array) { this.bytes = bytes }

  get remaining() { return this.bytes.length * 8 - this.position }

  peek(width: number) {
    if (this.remaining < width) return undefined
    let value = 0
    for (let i = this.position; i < this.position + width; i++) {
      value = 2 * value + ((this.bytes[i >> 3] >> (7 - i % 8)) & 1)
    }
    return value
  }

  read(name: string, width: number) {
    const value = this.peek(width)
    if (value === undefined) throw new RangeError(`Truncated ${name} at bit ${this.position} (needs ${width} bits)`)
    this.fields.push({ name, start: this.position, width, value, bits: value.toString(2).padStart(width, '0') })
    this.position += width
    return value
  }
}

export const aacSampleRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350] as const

const channelCounts: Readonly<Partial<Record<number, number>>> = {
  1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 8, 11: 7, 12: 8, 13: 24, 14: 8,
}

export function aacChannelCount(configuration: number) {
  return channelCounts[configuration]
}

export function bytesFromHex(text: string, limit: number) {
  if (text.length > limit * 4) throw new RangeError(`Enter at most ${limit} hexadecimal bytes`)
  const compact = text.replace(/\s/g, '')
  if (compact.length > limit * 2) throw new RangeError(`Enter at most ${limit} hexadecimal bytes`)
  if (!/^(?:[0-9a-f]{2})+$/i.test(compact)) throw new RangeError('Enter complete hexadecimal byte pairs such as 11 90')
  return Uint8Array.from(compact.match(/../g)!, (octet) => parseInt(octet, 16))
}

export function hexBytes(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}
