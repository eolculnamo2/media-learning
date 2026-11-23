import { rational } from '../../data/exactRational.ts'
import type { Rational } from '../../data/exactRational.ts'

export interface Mp4ByteRange {
  readonly start: bigint
  readonly end: bigint
}

export type Mp4SampleSizes =
  | { readonly kind: 'stsz'; readonly count: number; readonly commonSize: number }
  | { readonly kind: 'stsz'; readonly sizes: ArrayLike<number> }
  | { readonly kind: 'stz2'; readonly fieldSize: 4 | 8 | 16; readonly sizes: ArrayLike<number> }

export interface Mp4SampleDescription {
  readonly format: string
  readonly dataReferenceIndex: number
}

export interface Mp4ChunkRun {
  readonly firstChunk: number
  readonly samplesPerChunk: number
  readonly descriptionIndex: number
}

export interface Mp4Edit {
  readonly segmentDuration: bigint
  readonly mediaTime: bigint
  readonly mediaRate: number
}

export interface Mp4SampleTables<Description extends Mp4SampleDescription = Mp4SampleDescription> {
  readonly movieTimescale: number
  readonly mediaTimescale: number
  readonly descriptions: readonly Description[]
  readonly dataReferences: readonly { readonly selfContained: boolean }[]
  readonly sizes: Mp4SampleSizes
  readonly chunkOffsets: { readonly kind: 'stco' | 'co64'; readonly entries: readonly bigint[] }
  readonly stsc: readonly Mp4ChunkRun[]
  readonly stts: readonly { readonly count: number; readonly delta: number }[]
  readonly ctts?: { readonly version: 0 | 1; readonly runs: readonly { readonly count: number; readonly offset: number }[] }
  readonly syncSamples?: readonly number[]
  readonly edits?: { readonly version: 0 | 1; readonly entries: readonly Mp4Edit[] }
  /** Optional self-contained mdat payload bounds, excluding headers. */
  readonly mdatPayloads?: readonly Mp4ByteRange[]
}

const maxU32 = 0xffffffff
const maxU64 = (1n << 64n) - 1n
const minI32 = -(2 ** 31)

function integer(value: number, low: number, high: number, field: string) {
  if (!Number.isInteger(value) || value < low || value > high) throw new RangeError(`${field} is out of range`)
}

function exactInteger(value: bigint, low: bigint, high: bigint, field: string) {
  if (typeof value !== 'bigint' || value < low || value > high) throw new RangeError(`${field} is out of range`)
}

function floorIndex<T>(rows: readonly T[], atOrBefore: (row: T) => boolean) {
  let lo = 0
  let hi = rows.length
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2)
    if (atOrBefore(rows[mid])) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

function sizeIndex(table: Mp4SampleSizes) {
  if ('commonSize' in table) {
    integer(table.count, 0, maxU32, 'stsz sample count')
    integer(table.commonSize, 1, maxU32, 'stsz common size')
    return { count: table.count, bytesBefore: (index: number) => BigInt(index) * BigInt(table.commonSize) }
  }

  const count = table.sizes.length
  integer(count, 0, maxU32, 'Sample size count')
  if (table.kind === 'stz2' && ![4, 8, 16].includes(table.fieldSize)) throw new RangeError('Unsupported stz2 field width')
  const maxSize = table.kind === 'stz2' ? 2 ** table.fieldSize - 1 : maxU32
  const prefix = [0n]
  for (let i = 0; i < count; i++) {
    const value = table.sizes[i]
    integer(value, 0, maxSize, `${table.kind} sample size`)
    prefix.push(prefix[i] + BigInt(value))
  }
  return { count, bytesBefore: (index: number) => prefix[index] }
}

function indexChunks(table: Mp4SampleTables, count: number) {
  let firstSample = 1
  const chunks = table.chunkOffsets.entries.length
  const runs = table.stsc.map((row, index) => {
    const nextChunk = table.stsc[index + 1]?.firstChunk ?? chunks + 1
    integer(row.firstChunk, index === 0 ? 1 : table.stsc[index - 1].firstChunk + 1, index === 0 ? Math.min(1, chunks) : chunks, 'stsc first chunk')
    integer(nextChunk, row.firstChunk + 1, chunks + 1, 'stsc next chunk')
    integer(row.samplesPerChunk, 1, maxU32, 'stsc samples per chunk')
    integer(row.descriptionIndex, 1, table.descriptions.length, 'stsc description index')
    const runCount = BigInt(nextChunk - row.firstChunk) * BigInt(row.samplesPerChunk)
    if (runCount > BigInt(count - firstSample + 1)) throw new RangeError('stsc covers more samples than the size table')
    const run = { ...row, firstSample }
    firstSample += Number(runCount)
    return run
  })
  if (firstSample !== count + 1 || (!runs.length && chunks)) throw new RangeError('stsc coverage differs from the size table')
  return runs
}

function indexTime(table: Mp4SampleTables, count: number) {
  let firstSample = 1
  let mediaDuration = 0n
  const decode = table.stts.map(({ count: runCount, delta }) => {
    integer(runCount, 1, count - firstSample + 1, 'stts run count')
    const lastSample = firstSample + runCount - 1
    integer(delta, runCount === 1 && lastSample === count ? 0 : 1, maxU32, 'stts duration')
    const run = { firstSample, dts: mediaDuration, delta }
    firstSample += runCount
    mediaDuration += BigInt(delta) * BigInt(runCount)
    return run
  })
  if (firstSample !== count + 1) throw new RangeError('stts coverage differs from the size table')

  firstSample = 1
  const ctts = table.ctts
  if (ctts && ctts.version !== 0 && ctts.version !== 1) throw new RangeError('Unsupported ctts version')
  const composition = ctts?.runs.map(({ count: runCount, offset }) => {
    integer(runCount, 1, count - firstSample + 1, 'ctts run count')
    integer(offset, ctts.version === 0 ? 0 : minI32, ctts.version === 0 ? maxU32 : 2 ** 31 - 1, 'ctts offset')
    const run = { firstSample, offset }
    firstSample += runCount
    return run
  })
  if (composition && firstSample !== count + 1) throw new RangeError('ctts coverage differs from the size table')
  return { decode, composition, mediaDuration }
}

function indexEdits(table: Mp4SampleTables, mediaDuration: bigint) {
  const movieScale = BigInt(table.movieTimescale)
  const mediaScale = BigInt(table.mediaTimescale)
  const edits = table.edits
  // Movie and media values share the denominator mediaScale below.
  // The actual edit interval is represented in numerator units throughout.
  let trackDurationNumerator = 0n
  if (edits && edits.version !== 0 && edits.version !== 1) throw new RangeError('Unsupported elst version')
  const wide = edits?.version === 1
  const runs = edits?.entries.length ? edits.entries.map(({ segmentDuration, mediaTime, mediaRate }, index) => {
    exactInteger(segmentDuration, 0n, wide ? maxU64 : BigInt(maxU32), 'elst segment duration')
    const signedWidth = wide ? 1n << 63n : 1n << 31n
    exactInteger(mediaTime, -signedWidth, signedWidth - 1n, 'elst media time')
    if (mediaRate !== 1) throw new RangeError('Only rate-one elst entries are supported')
    const duration = segmentDuration * mediaScale
    const movieStart = trackDurationNumerator
    trackDurationNumerator += duration
    return { index: index + 1, duration, movieStart, mediaStart: mediaTime === -1n ? null : mediaTime * movieScale }
  }) : [{ index: null, duration: mediaDuration * movieScale, movieStart: 0n, mediaStart: 0n }]
  if (runs[0].index === null) trackDurationNumerator = runs[0].duration

  // Use the audio packet's nominal stts span. The codec determines decoded playout.
  function presentation(pts: bigint, duration: bigint) {
    const start = pts * movieScale
    const end = (pts + duration) * movieScale
    return runs.flatMap(({ index, movieStart, mediaStart, duration: editDuration }) => {
      if (mediaStart === null) return []
      const editEnd = mediaStart + editDuration
      const first = start > mediaStart ? start : mediaStart
      const last = end < editEnd ? end : editEnd
      if (last <= first) return []
      return [{
        edit: index,
        start: rational(movieStart + first - mediaStart, mediaScale),
        end: rational(movieStart + last - mediaStart, mediaScale),
        mediaStart: rational(first, movieScale),
        mediaEnd: rational(last, movieScale),
      }]
    })
  }

  return { presentation, trackDuration: rational(trackDurationNumerator, mediaScale) }
}

function validateChunkBounds(
  table: Mp4SampleTables,
  runs: ReturnType<typeof indexChunks>,
  bytesBefore: (index: number) => bigint,
) {
  const ranges = table.mdatPayloads?.slice().sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0)
  ranges?.forEach(({ start, end }, index) => {
    exactInteger(start, ranges[index - 1]?.end ?? 0n, maxU64, 'mdat payload start')
    exactInteger(end, start, maxU64, 'mdat payload end')
  })
  let runIndex = 0
  table.chunkOffsets.entries.forEach((offset, index) => {
    const chunk = index + 1
    exactInteger(offset, 0n, table.chunkOffsets.kind === 'stco' ? BigInt(maxU32) : maxU64, 'Chunk offset')
    if (runs[runIndex + 1]?.firstChunk === chunk) runIndex++
    const run = runs[runIndex]
    const first = run.firstSample - 1 + (chunk - run.firstChunk) * run.samplesPerChunk
    const end = offset + bytesBefore(first + run.samplesPerChunk) - bytesBefore(first)
    exactInteger(end, offset, maxU64, 'Chunk end')
    const description = table.descriptions[run.descriptionIndex - 1]
    if (ranges && table.dataReferences[description.dataReferenceIndex - 1].selfContained) {
      const range = ranges[floorIndex(ranges, (range) => range.start <= offset)]
      if (!range || end > range.end) throw new RangeError(`Chunk ${chunk} lies outside an mdat payload`)
    }
  })
}

export interface Mp4PresentationSpan {
  readonly edit: number | null
  readonly start: Rational
  readonly end: Rational
  readonly mediaStart: Rational
  readonly mediaEnd: Rational
}

/**
 * Build an index from already bounded, parsed flat-track tables. All sample, chunk,
 * description and data-reference numbers are 1-based. Exposed run indexes are also
 * 1-based. Byte ranges are half-open; DTS, PTS and duration are media ticks.
 * Presentation spans and track duration are exact movie ticks.
 */
export function buildMp4SampleIndex<Description extends Mp4SampleDescription>(table: Mp4SampleTables<Description>) {
  integer(table.movieTimescale, 1, maxU32, 'Movie timescale')
  integer(table.mediaTimescale, 1, maxU32, 'Media timescale')
  table.descriptions.forEach((description) => {
    if (description.format.length !== 4) throw new RangeError('Invalid sample-entry FourCC')
    integer(description.dataReferenceIndex, 1, Math.min(0xffff, table.dataReferences.length), 'Data reference index')
  })
  const { count, bytesBefore } = sizeIndex(table.sizes)
  const chunks = indexChunks(table, count)
  const { decode, composition, mediaDuration } = indexTime(table, count)
  const { presentation, trackDuration } = indexEdits(table, mediaDuration)
  const { syncSamples, chunkOffsets } = table
  syncSamples?.forEach((sample, index) => integer(sample, (syncSamples[index - 1] ?? 0) + 1, count, 'stss sync sample'))
  validateChunkBounds(table, chunks, bytesBefore)

  function previousSync(sample: number) {
    integer(sample, 1, count, 'Sample number')
    return syncSamples ? syncSamples[floorIndex(syncSamples, (entry) => entry <= sample)] ?? null : sample
  }

  function sample(sample: number) {
    integer(sample, 1, count, 'Sample number')
    const chunkRun = floorIndex(chunks, (run) => run.firstSample <= sample)
    const { firstChunk, firstSample, samplesPerChunk, descriptionIndex } = chunks[chunkRun]
    const chunkStep = Math.floor((sample - firstSample) / samplesPerChunk)
    const chunk = firstChunk + chunkStep
    const chunkFirstSample = firstSample + chunkStep * samplesPerChunk
    const chunkOffset = chunkOffsets.entries[chunk - 1]
    const relativeOffset = bytesBefore(sample - 1) - bytesBefore(chunkFirstSample - 1)
    const start = chunkOffset + relativeOffset
    const size = bytesBefore(sample) - bytesBefore(sample - 1)
    const description = table.descriptions[descriptionIndex - 1]
    const decodeRun = floorIndex(decode, (run) => run.firstSample <= sample)
    const decodeEntry = decode[decodeRun]
    const duration = BigInt(decodeEntry.delta)
    const dts = decodeEntry.dts + BigInt(sample - decodeEntry.firstSample) * duration
    const compositionRun = composition ? floorIndex(composition, (run) => run.firstSample <= sample) : -1
    const compositionOffset = BigInt(composition?.[compositionRun].offset ?? 0)
    const pts = dts + compositionOffset
    const nonOutput = table.ctts?.version === 1 && compositionOffset === BigInt(minI32)
    return {
      sample, chunk, chunkFirstSample, samplesPerChunk, chunkRun: chunkRun + 1, descriptionIndex, description,
      dataReference: table.dataReferences[description.dataReferenceIndex - 1],
      chunkOffset, relativeOffset, size, byteRange: { start, end: start + size },
      dts, duration, decodeRun: decodeRun + 1, pts, compositionOffset,
      compositionRun: compositionRun < 0 ? null : compositionRun + 1,
      presentation: nonOutput ? [] : presentation(pts, duration),
      isSync: previousSync(sample) === sample,
    }
  }

  return { sampleCount: count, mediaDuration, trackDuration, sample, previousSync }
}
