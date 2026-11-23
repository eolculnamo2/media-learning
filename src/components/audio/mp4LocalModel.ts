import type { BoundedByteReader } from './boundedByteReader.ts'
import { Mp4ReadError, mp4FourCC, readMp4BoxHeader, readMp4FullBox, readMp4Payload } from './mp4BoxReader.ts'
import type { Mp4Box } from './mp4BoxReader.ts'
import { readMp4Edits, readMp4FlatTables, uniqueMp4Box } from './mp4LocalTables.ts'
import { readMp4Description } from './mp4SampleEntry.ts'
import type { Mp4LocalDescription } from './mp4SampleEntry.ts'
import { buildMp4SampleIndex } from './mp4SampleTable.ts'
import type { Mp4ByteRange, Mp4SampleTables } from './mp4SampleTable.ts'

export const mp4LocalLimits = { maxReadBytes: 768 * 1024, maxTotalBytes: 4 * 1024 * 1024, maxBoxes: 512, maxDepth: 10, maxTracks: 16, maxDescriptions: 32 }
export const mp4PreviewLimits = { maxReadBytes: 64, maxTotalBytes: 4096 }

export interface Mp4TreeBox extends Mp4Box {
  readonly children: Mp4TreeBox[]
  readonly depth: number
}

type Timing = { timescale: number; duration: bigint | null; version: number }
type TrackHeader = { id: number; duration: bigint | null; version: number }
type ScanIssue = { status: Mp4ReadError['status']; message: string }
type SampleIndex = ReturnType<typeof buildMp4SampleIndex<Mp4LocalDescription>>

interface LocalTrack {
  readonly start: bigint
  handler?: string
  header?: TrackHeader
  media?: Timing
  balance?: number
  descriptions?: readonly Mp4LocalDescription[]
  dataReferences?: readonly { type: string; selfContained: boolean }[]
  tables?: Mp4SampleTables<Mp4LocalDescription>
  index?: SampleIndex
  readonly notices: string[]
  issue?: ScanIssue
}

interface ScanResult {
  readonly boxes: Mp4TreeBox[]
  readonly tracks: LocalTrack[]
  brands?: { major: string; minor: number; compatible: string[] }
  movie?: Timing
  readonly mdatPayloads: Mp4ByteRange[]
  readonly notices: string[]
  issue?: ScanIssue
  bytesRequested: number
}

const structuralContainers = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl', 'mvex'])

function createTreeScan(reader: BoundedByteReader) {
  let boxesRead = 0
  return async function scanChildren(target: Mp4TreeBox[], start: bigint, end: bigint, depth: number, recurse = false) {
    if (depth > mp4LocalLimits.maxDepth) throw new Mp4ReadError('limit', `Box nesting exceeds ${mp4LocalLimits.maxDepth} levels`)
    for (let cursor = start; cursor < end;) {
      if (boxesRead >= mp4LocalLimits.maxBoxes) throw new Mp4ReadError('limit', `Box count exceeds ${mp4LocalLimits.maxBoxes}`)
      boxesRead++
      const header = await readMp4BoxHeader(reader, cursor, end)
      const box = { ...header, children: [], depth }
      target.push(box)
      if (recurse && structuralContainers.has(box.type)) await scanChildren(box.children, box.payloadStart, box.end, depth + 1, true)
      cursor = box.end
    }
  }
}

type TreeScan = ReturnType<typeof createTreeScan>

function knownIssue(error: unknown): ScanIssue {
  if (error instanceof Mp4ReadError) return { status: error.status, message: error.message }
  if (error instanceof RangeError && error.message === 'Total read budget exhausted') return { status: 'limit', message: error.message }
  throw error
}

async function readBrands(reader: BoundedByteReader, box: Mp4Box): Promise<ScanResult['brands']> {
  const size = box.end - box.payloadStart
  if (size < 8n || size % 4n !== 0n) throw new Mp4ReadError('invalid', 'Invalid ftyp payload length')
  if (size > 264n) throw new Mp4ReadError('limit', 'ftyp exceeds the 64 compatible-brand limit')
  const view = await readMp4Payload(reader, box, Number(size))
  return { major: mp4FourCC(view, 0), minor: view.getUint32(4), compatible: Array.from({ length: (view.byteLength - 8) / 4 }, (_, i) => mp4FourCC(view, 8 + i * 4)) }
}

function durationAt(view: DataView, offset: number, version: number) {
  const wide = version === 1
  const duration = wide ? view.getBigUint64(offset) : BigInt(view.getUint32(offset))
  return duration === (wide ? 0xffffffffffffffffn : 0xffffffffn) ? null : duration
}

async function readTiming(reader: BoundedByteReader, box: Mp4Box): Promise<Timing> {
  const { version } = await readMp4FullBox(reader, box, [0, 1])
  const wide = version === 1
  const view = await readMp4Payload(reader, box, wide ? 12 : 8, wide ? 20 : 12)
  const timescale = view.getUint32(0)
  if (!timescale) throw new Mp4ReadError('invalid', `${box.type} has a zero timescale`)
  return { timescale, duration: durationAt(view, 4, version), version }
}

async function readTrackHeader(reader: BoundedByteReader, box: Mp4Box): Promise<TrackHeader> {
  const { version } = await readMp4FullBox(reader, box, [0, 1])
  const wide = version === 1
  const view = await readMp4Payload(reader, box, wide ? 16 : 12, wide ? 20 : 12)
  const id = view.getUint32(0)
  if (!id) throw new Mp4ReadError('invalid', 'tkhd has a zero track ID')
  return { id, duration: durationAt(view, 8, version), version }
}

async function readCountedChildren(reader: BoundedByteReader, box: Mp4TreeBox, scanChildren: TreeScan) {
  await readMp4FullBox(reader, box, [0])
  const count = (await readMp4Payload(reader, box, 4, 4)).getUint32(0)
  if (count > mp4LocalLimits.maxDescriptions) throw new Mp4ReadError('limit', `${box.type} exceeds the ${mp4LocalLimits.maxDescriptions}-entry limit`)
  await scanChildren(box.children, box.payloadStart + 8n, box.end, box.depth + 1)
  if (box.children.length !== count) throw new Mp4ReadError('invalid', `${box.type} entry count and box count disagree`)
  return box.children
}

async function readAudioTrack(reader: BoundedByteReader, track: LocalTrack, box: Mp4TreeBox, movie: Timing, mdatPayloads: readonly Mp4ByteRange[], scanChildren: TreeScan) {
  track.header = await readTrackHeader(reader, uniqueMp4Box(box.children, 'tkhd', true))
  const mdia = uniqueMp4Box(box.children, 'mdia', true)
  const handler = uniqueMp4Box(mdia.children, 'hdlr', true)
  await readMp4FullBox(reader, handler, [0])
  track.handler = mp4FourCC(await readMp4Payload(reader, handler, 4, 8), 0)
  if (track.handler !== 'soun') return
  track.media = await readTiming(reader, uniqueMp4Box(mdia.children, 'mdhd', true))
  const minf = uniqueMp4Box(mdia.children, 'minf', true)
  const smhd = uniqueMp4Box(minf.children, 'smhd')
  if (smhd) {
    await readMp4FullBox(reader, smhd, [0])
    track.balance = (await readMp4Payload(reader, smhd, 4, 4)).getInt16(0) / 256
  }
  const stbl = uniqueMp4Box(minf.children, 'stbl', true)
  const dinf = uniqueMp4Box(minf.children, 'dinf', true)
  const dref = uniqueMp4Box(dinf.children, 'dref', true)
  const stsd = uniqueMp4Box(stbl.children, 'stsd', true)
  const references = await readCountedChildren(reader, dref, scanChildren)
  const dataReferences = []
  for (const reference of references) {
    const { type } = reference
    const selfContained = (type === 'url ' || type === 'urn ') && ((await readMp4FullBox(reader, reference, [0])).flags & 1) !== 0
    dataReferences.push({ type, selfContained })
  }
  track.dataReferences = dataReferences
  if (dataReferences.some(({ selfContained }) => !selfContained)) track.notices.push('Unsupported external or unfamiliar data reference · local preview disabled for samples using it')
  const entries = await readCountedChildren(reader, stsd, scanChildren)
  const descriptions = []
  for (const entry of entries) {
    descriptions.push(await readMp4Description(reader, entry, async (start) => {
      await scanChildren(entry.children, start, entry.end, entry.depth + 1)
      return entry.children
    }))
  }
  track.descriptions = descriptions
  if (stbl.children.some(({ type }) => ['sbgp', 'sgpd', 'sdtp', 'subs'].includes(type))) {
    track.notices.push('Unsupported sample group, dependency or subsample interpretation · box ranges are shown in the tree')
  }
  if (stbl.children.some(({ type }) => ['saio', 'saiz', 'senc'].includes(type))) {
    track.notices.push('Unsupported auxiliary or encryption metadata · box ranges are shown in the tree')
  }
  if (stbl.children.some(({ type }) => type === 'stsh' || type === 'stps')) track.notices.push('Unsupported shadow or partial sync samples')
  const edts = uniqueMp4Box(box.children, 'edts')
  const elst = edts && uniqueMp4Box(edts.children, 'elst')
  const edits = elst && await readMp4Edits(reader, elst)
  const tables = {
    ...await readMp4FlatTables(reader, stbl.children),
    movieTimescale: movie.timescale, mediaTimescale: track.media.timescale,
    descriptions, dataReferences, edits, mdatPayloads,
  }
  track.tables = tables
  try {
    track.index = buildMp4SampleIndex(tables)
  } catch (error) {
    if (error instanceof RangeError) throw new Mp4ReadError('invalid', error.message)
    throw error
  }
}

/** Scan flat audio metadata. Known containers are walked, unknown boxes and mdat are skipped. */
export async function scanLocalMp4(reader: BoundedByteReader): Promise<ScanResult> {
  const result: ScanResult = { boxes: [], tracks: [], mdatPayloads: [], notices: [], bytesRequested: 0 }
  const scanChildren = createTreeScan(reader)
  try {
    await scanChildren(result.boxes, 0n, reader.byteLength, 0, true)
    const ftyp = uniqueMp4Box(result.boxes, 'ftyp')
    if (ftyp) result.brands = await readBrands(reader, ftyp)
    const moov = uniqueMp4Box(result.boxes, 'moov')
    if (result.boxes.some(({ type }) => type === 'moof') || moov?.children.some(({ type }) => type === 'mvex')) {
      result.notices.push('Unsupported fragmented samples · this inspector indexes the flat sample tables')
    }
    if (!moov) {
      if (result.notices.length) throw new Mp4ReadError('unsupported', 'Movie fragments require the fragment inspector and matching initialization metadata')
      throw new Mp4ReadError('invalid', 'Missing moov box')
    }
    if (moov.children.some(({ type }) => type === 'cmov')) throw new Mp4ReadError('unsupported', 'Compressed QuickTime movie metadata is unsupported')
    result.movie = await readTiming(reader, uniqueMp4Box(moov.children, 'mvhd', true))
    for (const box of result.boxes) {
      if (box.type === 'mdat') result.mdatPayloads.push({ start: box.payloadStart, end: box.end })
    }
    const tracks = moov.children.filter(({ type }) => type === 'trak')
    if (tracks.length > mp4LocalLimits.maxTracks) throw new Mp4ReadError('limit', `Track count exceeds ${mp4LocalLimits.maxTracks}`)
    const ids = new Set<number>()
    for (const box of tracks) {
      const track: LocalTrack = { start: box.start, notices: [] }
      result.tracks.push(track)
      try {
        await readAudioTrack(reader, track, box, result.movie, result.mdatPayloads, scanChildren)
        if (track.header && ids.has(track.header.id)) throw new Mp4ReadError('invalid', `Duplicate track ID ${track.header.id}`)
      } catch (error) {
        track.issue = knownIssue(error)
        track.index = undefined
      }
      if (track.header) ids.add(track.header.id)
    }
  } catch (error) {
    result.issue = knownIssue(error)
  }
  result.bytesRequested = reader.bytesRequested
  return result
}

/** Read at most 64 B of a selected, already validated local clear sample. */
export async function previewMp4Sample(reader: BoundedByteReader, sample: ReturnType<SampleIndex['sample']>) {
  if (!sample.dataReference.selfContained) throw new Mp4ReadError('unsupported', 'Sample uses an external or unfamiliar data reference')
  if (sample.description.encrypted) throw new Mp4ReadError('unsupported', 'Sample uses a protected sample entry')
  const length = Number(sample.size < BigInt(mp4PreviewLimits.maxReadBytes) ? sample.size : BigInt(mp4PreviewLimits.maxReadBytes))
  const start = sample.byteRange.start
  return { start, end: start + BigInt(length), bytes: length ? await reader.read(start, length) : new Uint8Array() }
}
