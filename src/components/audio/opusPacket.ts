export const OPUS_CLOCK_HZ = 48_000
export const OPUS_MAX_PACKET_TICKS = 5_760

const bandwidths = ['narrowband', 'medium-band', 'wideband', 'super-wideband', 'fullband'] as const

export function opusConfiguration(config: number) {
  if (!Number.isInteger(config) || config < 0 || config > 31) throw new RangeError('Opus configuration must be 0–31')
  if (config < 12) return { config, mode: 'SILK', bandwidth: bandwidths[config >> 2], frameTicks: [480, 960, 1920, 2880][config & 3] }
  if (config < 16) return { config, mode: 'Hybrid', bandwidth: bandwidths[3 + ((config - 12) >> 1)], frameTicks: [480, 960][config & 1] }
  return { config, mode: 'CELT', bandwidth: bandwidths[[0, 2, 3, 4][(config - 16) >> 2]], frameTicks: [120, 240, 480, 960][config & 3] }
}

export function readOpusToc(byte: number) {
  if (!Number.isInteger(byte) || byte < 0 || byte > 255) throw new RangeError('TOC must be one byte')
  return { ...opusConfiguration(byte >> 3), stereo: Boolean(byte & 4), code: byte & 3 }
}

interface OpusByteRange {
  start: number
  end: number
}

export interface OpusPacket {
  toc: ReturnType<typeof readOpusToc>
  frameCount: number
  durationTicks: number
  vbr: boolean
  headerBytes: number
  frameLengths: OpusByteRange[]
  paddingLength: OpusByteRange | null
  frames: OpusByteRange[]
  paddingBytes: number
  paddingIsZero: boolean
  byteLength: number
}

/** RFC 6716 §3 and Appendix B. Ranges are half-open, relative to this coded stream's packet. */
export function readOpusPacket(bytes: Uint8Array, selfDelimited = false): OpusPacket {
  if (!bytes.length) throw new RangeError('Missing TOC byte')
  const toc = readOpusToc(bytes[0])
  let offset = 1
  let end = bytes.length
  let frameCount = toc.code === 0 ? 1 : 2
  let vbr = toc.code === 2
  let paddingBytes = 0
  let paddingLength: OpusByteRange | null = null
  const frameLengths: OpusByteRange[] = []

  function byte(message: string) {
    if (offset >= end) throw new RangeError(message)
    return bytes[offset++]
  }
  function length() {
    const start = offset
    const first = byte('Missing frame length')
    const size = first < 252 ? first : first + 4 * byte('Truncated two-byte frame length')
    frameLengths.push({ start, end: offset })
    return size
  }

  if (toc.code === 3) {
    const count = byte('Missing code 3 frame count byte')
    frameCount = count & 63
    vbr = Boolean(count & 128)
    if (count & 64) {
      const start = offset
      let paddingByte: number
      do {
        paddingByte = byte('Truncated padding length')
        paddingBytes += paddingByte === 255 ? 254 : paddingByte
        end = bytes.length - paddingBytes
        if (end < offset) throw new RangeError('Padding exceeds packet length')
      } while (paddingByte === 255)
      paddingLength = { start, end: offset }
    }
  }

  const durationTicks = frameCount * toc.frameTicks
  if (!durationTicks || durationTicks > OPUS_MAX_PACKET_TICKS) {
    throw new RangeError('A packet must contain at least one frame and span at most 120 ms (5,760 ticks)')
  }

  const explicitSizes = Array.from({ length: vbr ? frameCount - 1 : 0 }, length)
  const finalCount = frameCount - explicitSizes.length
  const explicitTotal = explicitSizes.reduce((sum, size) => sum + size, 0)
  const finalSize = selfDelimited ? length() : (end - offset - explicitTotal) / finalCount
  if (!Number.isInteger(finalSize) || finalSize < 0) throw new RangeError('Frame sizes do not fit the payload')
  if (finalSize > 1275) throw new RangeError('An Opus frame cannot exceed 1,275 bytes')
  const payloadEnd = offset + explicitTotal + finalCount * finalSize
  if (payloadEnd > end) throw new RangeError('Declared frame lengths exceed the payload')

  const headerBytes = offset
  const sizes = [...explicitSizes, ...Array<number>(finalCount).fill(finalSize)]
  const frames = sizes.map((size) => {
    const start = offset
    offset += size
    return { start, end: offset }
  })
  const byteLength = payloadEnd + paddingBytes
  return {
    toc, frameCount, durationTicks, vbr, headerBytes, frameLengths, paddingLength, frames, paddingBytes,
    paddingIsZero: bytes.subarray(payloadEnd, byteLength).every((value) => value === 0), byteLength,
  }
}

export function readOpusMultistream(bytes: Uint8Array, streamCount: number) {
  if (!Number.isInteger(streamCount) || streamCount < 1 || streamCount > 255) throw new RangeError('Invalid Opus stream count')
  const streams: { offset: number; packet: OpusPacket }[] = []
  let offset = 0
  for (let stream = 0; stream < streamCount; stream++) {
    const packet = readOpusPacket(bytes.subarray(offset), stream < streamCount - 1)
    if (streams.length && packet.durationTicks !== streams[0].packet.durationTicks) {
      throw new RangeError('Parallel Opus packets must represent the same duration')
    }
    streams.push({ offset, packet })
    offset += packet.byteLength
  }
  return { streams, durationTicks: streams[0].packet.durationTicks }
}

/** Packet-construction example only. Frame bytes are deterministic placeholders. */
export function makeOpusPacket(config: number, stereo: boolean, sizes: number[], paddingBytes = 0) {
  const { frameTicks } = opusConfiguration(config)
  if (!sizes.length || sizes.length * frameTicks > OPUS_MAX_PACKET_TICKS) throw new RangeError('Aggregation exceeds 120 ms')
  if (sizes.some((size) => !Number.isInteger(size) || size < 0 || size > 1275)) throw new RangeError('Invalid frame size')
  if (!Number.isInteger(paddingBytes) || paddingBytes < 0 || paddingBytes > 4096) throw new RangeError('Example padding exceeds 4,096 bytes')
  const equal = sizes.every((size) => size === sizes[0])
  const code = paddingBytes || sizes.length > 2 ? 3 : sizes.length === 1 ? 0 : equal ? 1 : 2
  const header = [(config << 3) | (stereo ? 4 : 0) | code]
  const vbr = code === 2 || (code === 3 && !equal)
  if (code === 3) {
    header.push(sizes.length | (vbr ? 128 : 0) | (paddingBytes ? 64 : 0))
    if (paddingBytes) {
      let remaining = paddingBytes
      while (remaining >= 255) {
        header.push(255)
        remaining -= 254
      }
      header.push(remaining)
    }
  }
  if (vbr) {
    for (const size of sizes.slice(0, -1)) {
      if (size < 252) header.push(size)
      else {
        const first = 252 + (size & 3)
        header.push(first, (size - first) / 4)
      }
    }
  }
  const bytes = new Uint8Array(header.length + sizes.reduce((sum, size) => sum + size, paddingBytes))
  bytes.set(header)
  let offset = header.length
  sizes.forEach((size, index) => {
    bytes.fill((index % 254) + 1, offset, offset + size)
    offset += size
  })
  return bytes
}
