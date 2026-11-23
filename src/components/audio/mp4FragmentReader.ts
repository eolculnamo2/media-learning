import type { BoundedByteReader } from './boundedByteReader.ts'
import { Mp4ReadError, mp4FourCC, readMp4BoxHeader, readMp4FullBox, readMp4Payload } from './mp4BoxReader.ts'
import type { Mp4Box } from './mp4BoxReader.ts'
import { uniqueMp4Box } from './mp4LocalTables.ts'
import { resolveMovieFragments } from './mp4FragmentModel.ts'
import type { FragmentRun, FragmentTrackInitialization, MovieFragment, ResolvedMovieFragment, TrackFragment } from './mp4FragmentModel.ts'

export const fragmentReadLimits = {
  maxReadBytes: 65536, maxTotalBytes: 1024 * 1024, boxes: 1024, samples: 4096,
}

interface FragmentBox extends Mp4Box {
  children: FragmentBox[]
}

const containerTypes = new Set(['moov', 'mvex', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf'])

function exactPayload(box: Mp4Box, bytes: number) {
  if (box.end - box.payloadStart !== BigInt(bytes)) {
    throw new Mp4ReadError('invalid', `${box.type} length disagrees with its fields at byte ${box.start}`)
  }
}

async function scanBoxes(reader: BoundedByteReader) {
  let boxes = 0
  async function scan(start: bigint, end: bigint, depth: number): Promise<FragmentBox[]> {
    const result: FragmentBox[] = []
    while (start < end) {
      if (++boxes > fragmentReadLimits.boxes || depth > 6) throw new Mp4ReadError('limit', 'Fragment box count or nesting limit reached')
      const box = await readMp4BoxHeader(reader, start, end)
      const children = containerTypes.has(box.type) ? await scan(box.payloadStart, box.end, depth + 1) : []
      result.push({ ...box, children })
      start = box.end
    }
    return result
  }
  return scan(0n, reader.byteLength, 0)
}

async function readInitialization(reader: BoundedByteReader, movie: FragmentBox) {
  const tracks = new Map<number, FragmentTrackInitialization>()
  for (const track of movie.children.filter(box => box.type === 'trak')) {
    const trackHeader = uniqueMp4Box(track.children, 'tkhd', true)
    const media = uniqueMp4Box(track.children, 'mdia', true)
    const header = uniqueMp4Box(media.children, 'mdhd', true)
    const handlerBox = uniqueMp4Box(media.children, 'hdlr', true)
    const trackVersion = (await readMp4FullBox(reader, trackHeader, [0, 1])).version
    const mediaVersion = (await readMp4FullBox(reader, header, [0, 1])).version
    await readMp4FullBox(reader, handlerBox, [0])
    const id = (await readMp4Payload(reader, trackHeader, 4, trackVersion === 1 ? 20 : 12)).getUint32(0)
    const timescale = BigInt((await readMp4Payload(reader, header, 4, mediaVersion === 1 ? 20 : 12)).getUint32(0))
    const handler = mp4FourCC(await readMp4Payload(reader, handlerBox, 4, 8), 0)
    if (id === 0 || tracks.has(id) || timescale === 0n) throw new Mp4ReadError('invalid', 'Invalid or duplicated initialization track ID or timescale')
    const mediaInfo = uniqueMp4Box(media.children, 'minf')
    const sampleTable = mediaInfo && uniqueMp4Box(mediaInfo.children, 'stbl')
    const decodeTable = sampleTable && uniqueMp4Box(sampleTable.children, 'stts')
    let initialDecodeTime: bigint | undefined
    if (decodeTable) {
      await readMp4FullBox(reader, decodeTable, [0])
      const count = (await readMp4Payload(reader, decodeTable, 4, 4)).getUint32(0)
      if (count > fragmentReadLimits.samples) throw new Mp4ReadError('limit', 'Initialization stts entry limit reached')
      exactPayload(decodeTable, 8 + count * 8)
      initialDecodeTime = 0n
      if (count !== 0) {
        const entries = await readMp4Payload(reader, decodeTable, count * 8, 8)
        for (let index = 0; index < count; index++) {
          initialDecodeTime += BigInt(entries.getUint32(index * 8)) * BigInt(entries.getUint32(index * 8 + 4))
        }
      }
    }
    tracks.set(id, { timescale, handler, initialDecodeTime })
  }
  const extendsBox = uniqueMp4Box(movie.children, 'mvex')
  for (const trex of extendsBox?.children.filter(box => box.type === 'trex') ?? []) {
    await readMp4FullBox(reader, trex, [0])
    exactPayload(trex, 24)
    const view = await readMp4Payload(reader, trex, 20, 4)
    const id = view.getUint32(0)
    const init = tracks.get(id)
    if (!init || init.defaults) throw new Mp4ReadError('invalid', 'trex has an unknown or duplicated track ID')
    init.defaults = {
      descriptionIndex: view.getUint32(4), duration: BigInt(view.getUint32(8)), size: BigInt(view.getUint32(12)),
    }
  }
  return tracks
}

async function readTrackHeader(reader: BoundedByteReader, box: Mp4Box) {
  const { flags } = await readMp4FullBox(reader, box, [0])
  if (flags & ~0x03003b) throw new Mp4ReadError('unsupported', 'Unknown tfhd flags')
  const present = (mask: number) => (flags & mask) !== 0
  const expected = 4 + (present(1) ? 8 : 0) + [2, 8, 16, 32].filter(present).length * 4
  exactPayload(box, 4 + expected)
  const view = await readMp4Payload(reader, box, expected, 4)
  const trackId = view.getUint32(0)
  let cursor = 4
  const baseDataOffset = present(1) ? view.getBigUint64(cursor) : undefined
  if (present(1)) cursor += 8
  const field = (mask: number) => {
    if (!present(mask)) return undefined
    const value = view.getUint32(cursor)
    cursor += 4
    return value
  }
  const descriptionIndex = field(2)
  const duration = field(8)
  const size = field(16)
  return {
    trackId, baseDataOffset, defaultBaseIsMoof: present(0x020000), emptyDuration: present(0x010000),
    defaults: { descriptionIndex, duration: duration === undefined ? undefined : BigInt(duration), size: size === undefined ? undefined : BigInt(size) },
  }
}

async function readRun(reader: BoundedByteReader, box: Mp4Box, sampleBudget: number): Promise<FragmentRun> {
  const { version, flags } = await readMp4FullBox(reader, box, [0, 1])
  const present = (mask: number) => (flags & mask) !== 0
  if (flags & ~0x000f05) throw new Mp4ReadError('unsupported', 'Unknown trun flags')
  if (present(4) && present(0x400)) throw new Mp4ReadError('invalid', 'trun carries both first-sample and per-sample flags')
  const count = (await readMp4Payload(reader, box, 4, 4)).getUint32(0)
  if (count > sampleBudget) throw new Mp4ReadError('limit', 'Fragment sample entry limit reached')
  const prefix = [1, 4].filter(present).length * 4
  const row = [0x100, 0x200, 0x400, 0x800].filter(present).length * 4
  const payload = prefix + row * count
  exactPayload(box, 8 + payload)
  const view = payload === 0 ? new DataView(new ArrayBuffer(0)) : await readMp4Payload(reader, box, payload, 8)
  let cursor = prefix
  const read = (signed = false) => {
    const value = signed ? view.getInt32(cursor) : view.getUint32(cursor)
    cursor += 4
    return BigInt(value)
  }
  return {
    dataOffset: present(1) ? BigInt(view.getInt32(0)) : undefined,
    samples: Array.from({ length: count }, () => {
      const duration = present(0x100) ? read() : undefined
      const size = present(0x200) ? read() : undefined
      if (present(0x400)) cursor += 4
      const compositionOffset = present(0x800) ? read(version === 1) : undefined
      return { duration, size, compositionOffset }
    }),
  }
}

export interface FragmentInspection {
  boxes: FragmentBox[]
  fragments: MovieFragment[]
  tracks: Map<number, FragmentTrackInitialization>
  resolved: ResolvedMovieFragment[]
  resolutionError?: string
  bytesRequested: number
}

/** The companion initialization supplies track clocks and defaults. It occupies
 * its own byte space. Media offsets always address the selected media file. */
export async function inspectMp4Fragments(media: BoundedByteReader, init?: BoundedByteReader): Promise<FragmentInspection> {
  const boxes = await scanBoxes(media)
  const localMovie = uniqueMp4Box(boxes, 'moov')
  if (init && localMovie) throw new Mp4ReadError('invalid', 'The media file already contains its own initialization')
  const movie = init ? uniqueMp4Box(await scanBoxes(init), 'moov', true) : localMovie
  const tracks = movie ? await readInitialization(init ?? media, movie) : new Map<number, FragmentTrackInitialization>()
  const mediaData = boxes.filter(({ type }) => type === 'mdat').map(({ payloadStart, end }) => ({ start: payloadStart, end }))
  const fragments: MovieFragment[] = []
  let remainingSamples = fragmentReadLimits.samples
  for (const moof of boxes.filter(({ type }) => type === 'moof')) {
    const mfhd = uniqueMp4Box(moof.children, 'mfhd', true)
    await readMp4FullBox(media, mfhd, [0])
    exactPayload(mfhd, 8)
    const sequence = (await readMp4Payload(media, mfhd, 4, 4)).getUint32(0)
    const fragmentTracks: TrackFragment[] = []
    for (const traf of moof.children.filter(({ type }) => type === 'traf')) {
      const header = await readTrackHeader(media, uniqueMp4Box(traf.children, 'tfhd', true))
      const tfdt = uniqueMp4Box(traf.children, 'tfdt')
      let decodeTime: bigint | undefined
      if (tfdt) {
        const { version } = await readMp4FullBox(media, tfdt, [0, 1])
        exactPayload(tfdt, version === 1 ? 12 : 8)
        const value = await readMp4Payload(media, tfdt, version === 1 ? 8 : 4, 4)
        decodeTime = version === 1 ? value.getBigUint64(0) : BigInt(value.getUint32(0))
      }
      const runs: FragmentRun[] = []
      const runBoxes = traf.children.filter(({ type }) => type === 'trun')
      if (header.emptyDuration && runBoxes.length > 0) throw new Mp4ReadError('invalid', 'An empty-duration traf contains trun boxes')
      for (const trun of runBoxes) {
        const run = await readRun(media, trun, remainingSamples)
        remainingSamples -= run.samples.length
        runs.push(run)
      }
      fragmentTracks.push({ ...header, decodeTime, runs })
    }
    fragments.push({ offset: moof.start, sequence, tracks: fragmentTracks })
  }
  let resolved: ResolvedMovieFragment[] = []
  let resolutionError: string | undefined
  try {
    if (movie && fragments.some(fragment => fragment.tracks.some(track => !tracks.has(track.trackId)))) {
      throw new RangeError('A fragment track ID is missing from the initialization')
    }
    resolved = resolveMovieFragments(fragments, tracks, mediaData)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    resolutionError = error.message
  }
  return { boxes, fragments, tracks, resolved, resolutionError, bytesRequested: media.bytesRequested + (init?.bytesRequested ?? 0) }
}
