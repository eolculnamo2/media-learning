const decoder = new TextDecoder()

export function opusSignature(bytes: Uint8Array, signature: 'OpusHead' | 'OpusTags') {
  return [...signature].every((character, index) => character.charCodeAt(0) === bytes[index])
}

export function readOpusHead(bytes: Uint8Array) {
  if (!opusSignature(bytes, 'OpusHead') || bytes.length < 19) throw new RangeError('Missing or truncated OpusHead')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = bytes[8]
  if (version >= 16) throw new RangeError('Unsupported major OpusHead version')
  const channels = bytes[9]
  const preSkip = view.getUint16(10, true)
  const inputRate = view.getUint32(12, true)
  const gainQ8 = view.getInt16(16, true)
  const family = bytes[18]
  if (!channels || (family === 0 && channels > 2) || (family === 1 && channels > 8)) {
    throw new RangeError('Invalid output channel count for the mapping family')
  }
  if (![0, 1, 255].includes(family)) {
    return { version, channels, preSkip, inputRate, gainQ8, family, mapping: null }
  }
  if (family === 0) {
    return {
      version, channels, preSkip, inputRate, gainQ8, family,
      mapping: { streams: 1, coupled: channels - 1, output: channels === 1 ? [0] : [0, 1] },
    }
  }
  if (bytes.length < 21 + channels) throw new RangeError('Truncated OpusHead channel mapping')
  const streams = bytes[19]
  const coupled = bytes[20]
  const output = Array.from(bytes.subarray(21, 21 + channels))
  if (!streams || coupled > streams || streams + coupled > 255 || output.some((index) => index !== 255 && index >= streams + coupled)) {
    throw new RangeError('Invalid OpusHead channel mapping')
  }
  return { version, channels, preSkip, inputRate, gainQ8, family, mapping: { streams, coupled, output } }
}

export function readOpusTags(bytes: Uint8Array) {
  if (!opusSignature(bytes, 'OpusTags')) throw new RangeError('Missing OpusTags')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8
  function uint() {
    if (offset + 4 > bytes.length) throw new RangeError('Truncated OpusTags length or count')
    const value = view.getUint32(offset, true)
    offset += 4
    return value
  }
  function string(display: boolean) {
    const length = uint()
    if (length > bytes.length - offset) throw new RangeError('Declared OpusTags string exceeds the packet')
    const end = offset + length
    const text = display ? decoder.decode(bytes.subarray(offset, Math.min(end, offset + 256))) + (length > 256 ? '…' : '') : ''
    offset = end
    return text
  }
  const vendor = string(true)
  const count = uint()
  if (count > Math.floor((bytes.length - offset) / 4)) throw new RangeError('Declared OpusTags count exceeds the packet')
  const comments: string[] = []
  for (let index = 0; index < count; index++) {
    const display = index < 16
    const value = string(display)
    if (display) comments.push(value)
  }
  return { vendor, count, comments, trailingBytes: bytes.length - offset }
}
