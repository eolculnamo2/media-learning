import type { BoundedByteReader } from './boundedByteReader.ts'

const OGG_FIXED_HEADER_BYTES = 27
export const OGG_MAX_PAGE_BYTES = 65_307
export const oggScanLimits = {
  maxReadBytes: OGG_MAX_PAGE_BYTES,
  maxTotalBytes: 512 * 1024,
  maxPages: 128,
  maxPackets: 1024,
} as const

export interface OggPacketFragment {
  pageIndex: number
  firstLace: number
  laceCount: number
  /** Exact half-open byte range in the physical file. A zero lace can terminate a packet without bytes. */
  start: bigint
  end: bigint
}

export interface OggPacket {
  index: number
  serial: number
  startPageIndex: number
  endPageIndex: number
  fragments: OggPacketFragment[]
  bytes: Uint8Array
}

export interface OggPage {
  index: number
  start: bigint
  end: bigint
  bodyStart: bigint
  serial: number
  sequence: number
  granule: bigint
  continuation: boolean
  bos: boolean
  eos: boolean
  lacing: Uint8Array
  transmittedCrc: number
  calculatedCrc: number
  completedPackets: number[]
}

export interface OggScanResult {
  pages: OggPage[]
  packets: OggPacket[]
  status: 'complete' | 'limit' | 'truncated' | 'invalid' | 'unsupported'
  message: string
  bytesRequested: number
  /** Present when the last verified page ends in an uncompleted packet. */
  partialFragments: OggPacketFragment[]
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value << 24
  for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc >>> 31 ? 0x04c11db7 : 0)
  return crc
})

/** RFC 3533 page checksum. Always treat the transmitted checksum field as zero. */
export function oggPageCrc(page: Uint8Array) {
  let crc = 0
  for (let index = 0; index < page.length; index++) {
    const value = index >= 22 && index < 26 ? 0 : page[index]
    crc = (crc << 8) ^ crcTable[(crc >>> 24) ^ value]
  }
  return crc >>> 0
}

function joinPacketParts(parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

/** Contiguous Ogg v0 scan from byte zero for one BOS-to-EOS logical stream. No resync or hole repair. */
export async function scanOggPages(reader: BoundedByteReader): Promise<OggScanResult> {
  const pages: OggPage[] = []
  const packets: OggPacket[] = []
  let offset = 0n
  let parts: Uint8Array[] = []
  let fragments: OggPacketFragment[] = []
  function stop(status: OggScanResult['status'], message: string): OggScanResult {
    return { pages, packets, status, message, bytesRequested: reader.bytesRequested, partialFragments: fragments }
  }
  const scanEnd = BigInt(oggScanLimits.maxTotalBytes)
  while (offset < reader.byteLength) {
    if (pages.at(-1)?.eos) {
      if (reader.byteLength - offset < BigInt(OGG_FIXED_HEADER_BYTES)) {
        return stop('truncated', 'Trailing bytes after EOS do not form an Ogg header')
      }
      if (offset + BigInt(OGG_FIXED_HEADER_BYTES) > scanEnd) return stop('limit', 'Byte limit reached at EOS')
      const next = await reader.read(offset, OGG_FIXED_HEADER_BYTES)
      const start = new DataView(next.buffer, next.byteOffset, next.byteLength)
      if (start.getUint32(0) !== 0x4f676753) return stop('invalid', 'Unexpected data after EOS')
      if (start.getUint32(14, true) === pages[0].serial) return stop('invalid', 'Page for the same logical stream after EOS')
      return stop('unsupported', 'Chained Ogg logical streams are outside this scan')
    }
    if (pages.length === oggScanLimits.maxPages || packets.length === oggScanLimits.maxPackets) {
      return stop('limit', 'Page or reconstructed packet limit reached')
    }
    const lacingStart = offset + BigInt(OGG_FIXED_HEADER_BYTES)
    if (lacingStart > reader.byteLength) return stop('truncated', 'Incomplete Ogg page header')
    if (lacingStart > scanEnd) return stop('limit', 'Byte limit reached before the next Ogg page header')
    const header = await reader.read(offset, OGG_FIXED_HEADER_BYTES)
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength)
    if (view.getUint32(0) !== 0x4f676753) return stop('invalid', 'Missing OggS capture pattern')
    if (header[4] !== 0) return stop('unsupported', 'Unsupported Ogg bitstream version')
    const flags = header[5]
    if (flags & 0xf8) return stop('invalid', 'Reserved Ogg page flags are set')
    const serial = view.getUint32(14, true)
    const sequence = view.getUint32(18, true)
    const continuation = Boolean(flags & 1)
    const bos = Boolean(flags & 2)
    const eos = Boolean(flags & 4)

    const first = pages[0]
    const previous = pages.at(-1)
    if (first && serial !== first.serial) return stop('unsupported', 'Multiplexed Ogg logical streams are outside this scan')
    if (bos !== !first || (!first && continuation)) return stop('invalid', 'Unexpected beginning-of-stream or continuation flag')
    if (previous && sequence !== ((previous.sequence + 1) >>> 0)) return stop('invalid', 'Ogg page sequence is discontinuous')

    const laceCount = header[26]
    const bodyStart = lacingStart + BigInt(laceCount)
    if (bodyStart > reader.byteLength) return stop('truncated', 'Incomplete Ogg lacing table')
    if (bodyStart > scanEnd) return stop('limit', 'Byte limit reached inside the Ogg lacing table')
    const lacing = laceCount ? await reader.read(lacingStart, laceCount) : new Uint8Array(0)
    const bodyLength = lacing.reduce((size, lace) => size + lace, 0)
    const end = bodyStart + BigInt(bodyLength)
    if (end > reader.byteLength) return stop('truncated', 'Incomplete Ogg page body')
    if (end > scanEnd) return stop('limit', 'Byte limit reached before the complete Ogg page body')
    if (laceCount && continuation !== Boolean(fragments.length)) return stop('invalid', 'Page continuation flag disagrees with preceding packet lacing')
    if (packets.length + lacing.filter((lace) => lace < 255).length > oggScanLimits.maxPackets) {
      return stop('limit', 'Reconstructed packet limit would be exceeded on the next page')
    }

    const body = bodyLength ? await reader.read(bodyStart, bodyLength) : new Uint8Array(0)
    const calculatedCrc = oggPageCrc(joinPacketParts([header, lacing, body]))
    const transmittedCrc = view.getUint32(22, true)
    const completedPackets: number[] = []
    const page: OggPage = {
      index: pages.length, start: offset, end, bodyStart, serial, sequence, granule: view.getBigInt64(6, true),
      continuation, bos, eos, lacing, calculatedCrc, transmittedCrc, completedPackets,
    }
    pages.push(page)
    if (calculatedCrc !== transmittedCrc) return stop('invalid', `Ogg CRC mismatch on page sequence ${sequence}`)

    let bodyOffset = 0
    let fragmentStart = 0
    let firstLace = 0
    lacing.forEach((lace, index) => {
      bodyOffset += lace
      if (lace === 255 && index !== lacing.length - 1) return
      parts.push(body.subarray(fragmentStart, bodyOffset))
      fragments.push({
        pageIndex: page.index, firstLace, laceCount: index + 1 - firstLace,
        start: bodyStart + BigInt(fragmentStart), end: bodyStart + BigInt(bodyOffset),
      })
      fragmentStart = bodyOffset
      firstLace = index + 1
      if (lace === 255) return
      const packetIndex = packets.length
      packets.push({
        index: packetIndex, serial, startPageIndex: fragments[0].pageIndex, endPageIndex: page.index,
        fragments, bytes: joinPacketParts(parts),
      })
      completedPackets.push(packetIndex)
      fragments = []
      parts = []
    })
    if (eos && fragments.length) return stop('invalid', 'EOS page leaves an unfinished Ogg packet')
    offset = end
  }
  if (!pages.length) return stop('truncated', 'No Ogg pages')
  if (fragments.length) return stop('truncated', 'File ends before an Ogg packet terminates')
  if (!pages.at(-1)?.eos) return stop('truncated', 'File ends before an Ogg EOS page')
  return stop('complete', 'Reached EOS at the physical end of the file')
}
