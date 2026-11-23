export interface FragmentDefaults {
  duration?: bigint
  size?: bigint
  descriptionIndex?: number
}

export interface FragmentSampleFields {
  duration?: bigint
  size?: bigint
  compositionOffset?: bigint
}

export interface FragmentRun {
  dataOffset?: bigint
  samples: readonly FragmentSampleFields[]
}

export interface TrackFragment {
  trackId: number
  baseDataOffset?: bigint
  defaultBaseIsMoof?: boolean
  decodeTime?: bigint
  emptyDuration?: boolean
  defaults: FragmentDefaults
  runs: readonly FragmentRun[]
}

export interface MovieFragment {
  offset: bigint
  sequence: number
  tracks: readonly TrackFragment[]
}

export interface FragmentTrackInitialization {
  defaults?: FragmentDefaults
  timescale?: bigint
  handler?: string
  initialDecodeTime?: bigint
}

export interface FragmentByteRange {
  start: bigint
  end: bigint
}

type SampleSource = 'trun' | 'tfhd' | 'trex'
type BaseSource = 'tfhd absolute' | 'moof start' | 'preceding traf data end'

export interface FragmentSample {
  runIndex: number
  sampleIndex: number
  dts: bigint
  pts: bigint
  duration: bigint
  durationSource: SampleSource
  size: bigint
  sizeSource: SampleSource
  descriptionIndex?: number
  descriptionSource?: 'tfhd' | 'trex'
  bytes: FragmentByteRange
}

export interface ResolvedTrackFragment {
  trackId: number
  timescale?: bigint
  handler?: string
  baseDataOffset: bigint
  baseSource: BaseSource
  decodeTime: bigint
  decodeEnd: bigint
  decodeSource: 'tfdt' | 'previous decode end' | 'initial media decode end'
  runs: { start: bigint; end: bigint; addressSource: 'base + signed trun offset' | 'previous run end' | 'base'; samples: FragmentSample[] }[]
}

export interface ResolvedMovieFragment {
  sequence: number
  offset: bigint
  tracks: ResolvedTrackFragment[]
}

function inherited(explicit: bigint | undefined, header: bigint | undefined, init: bigint | undefined, name: string, trackId: number) {
  const value = explicit ?? header ?? init
  if (value === undefined) throw new RangeError(`Track ${trackId} is missing sample ${name} (trun, tfhd and trex)`)
  if (value < 0n || value > 0xffff_ffffn) throw new RangeError(`Sample ${name} must be uint32`)
  const source: SampleSource = explicit !== undefined ? 'trun' : header !== undefined ? 'tfhd' : 'trex'
  return { value, source }
}

/** Resolve in moof/traf/trun order. Offsets are absolute in the media reader's coordinate space.
 * Byte and decode ranges are half-open. Times use each track's media clock and precede edits. */
export function resolveMovieFragments(
  fragments: readonly MovieFragment[],
  initialization: ReadonlyMap<number, FragmentTrackInitialization>,
  mediaData: readonly FragmentByteRange[],
): ResolvedMovieFragment[] {
  const lastDecodeEnd = new Map<number, bigint>()
  const occupied: FragmentByteRange[] = []
  const resolved = fragments.map(fragment => {
    if (fragment.offset < 0n || !Number.isInteger(fragment.sequence) || fragment.sequence < 0 || fragment.sequence > 0xffff_ffff) {
      throw new RangeError('Invalid moof offset or mfhd sequence')
    }
    let previousTrackDataEnd: bigint | undefined
    const tracks = fragment.tracks.map((track): ResolvedTrackFragment => {
      if (!Number.isInteger(track.trackId) || track.trackId < 1 || track.trackId > 0xffff_ffff) throw new RangeError('Invalid track ID')
      const init = initialization.get(track.trackId)
      const inheritedDecodeTime = lastDecodeEnd.get(track.trackId)
      const decodeTime = track.decodeTime ?? inheritedDecodeTime ?? init?.initialDecodeTime
      if (decodeTime === undefined) throw new RangeError(`Track ${track.trackId} has no tfdt or known initial decode end`)
      if (decodeTime < 0n || (track.decodeTime !== undefined && track.decodeTime > 0xffff_ffff_ffff_ffffn)) {
        throw new RangeError('Invalid decode time')
      }
      const decodeSource = track.decodeTime !== undefined ? 'tfdt'
        : inheritedDecodeTime !== undefined ? 'previous decode end' : 'initial media decode end'
      const baseSource: BaseSource = track.baseDataOffset !== undefined ? 'tfhd absolute'
        : track.defaultBaseIsMoof || previousTrackDataEnd === undefined ? 'moof start' : 'preceding traf data end'
      const baseDataOffset = track.baseDataOffset ?? (baseSource === 'moof start' ? fragment.offset : previousTrackDataEnd!)
      if (baseDataOffset < 0n || baseDataOffset > 0xffff_ffff_ffff_ffffn) throw new RangeError('Invalid base data offset')
      let nextDts = decodeTime
      let previousRunEnd: bigint | undefined
      let trackDataEnd: bigint | undefined
      const descriptionIndex = track.defaults.descriptionIndex ?? init?.defaults?.descriptionIndex
      if (descriptionIndex !== undefined && (!Number.isInteger(descriptionIndex) || descriptionIndex < 1 || descriptionIndex > 0xffff_ffff)) {
        throw new RangeError('Invalid one-based sample description index')
      }
      const runs = track.runs.map((run, runIndex) => {
        if (run.dataOffset !== undefined && (run.dataOffset < -0x8000_0000n || run.dataOffset > 0x7fff_ffffn)) {
          throw new RangeError('trun data offset must be signed int32')
        }
        const start = run.dataOffset === undefined ? previousRunEnd ?? baseDataOffset : baseDataOffset + run.dataOffset
        if (start < 0n) throw new RangeError('Run starts before byte zero')
        const addressSource = run.dataOffset !== undefined ? 'base + signed trun offset' as const
          : previousRunEnd !== undefined ? 'previous run end' as const : 'base' as const
        let nextByte = start
        const samples = run.samples.map((sample, sampleIndex): FragmentSample => {
          const duration = inherited(sample.duration, track.defaults.duration, init?.defaults?.duration, 'duration', track.trackId)
          const size = inherited(sample.size, track.defaults.size, init?.defaults?.size, 'size', track.trackId)
          const bytes = { start: nextByte, end: nextByte + size.value }
          if (!mediaData.some(range => range.start <= bytes.start && bytes.end <= range.end)) {
            throw new RangeError(`Track ${track.trackId} sample byte range [${bytes.start}, ${bytes.end}) is outside mdat payloads`)
          }
          const compositionOffset = sample.compositionOffset ?? 0n
          if (compositionOffset < -0x8000_0000n || compositionOffset > 0xffff_ffffn) throw new RangeError('Invalid composition offset')
          const result: FragmentSample = {
            runIndex, sampleIndex, dts: nextDts, pts: nextDts + compositionOffset,
            duration: duration.value, durationSource: duration.source, size: size.value, sizeSource: size.source,
            descriptionIndex, descriptionSource: descriptionIndex === undefined ? undefined
              : track.defaults.descriptionIndex !== undefined ? 'tfhd' : 'trex',
            bytes,
          }
          if (size.value !== 0n) occupied.push(bytes)
          nextDts += duration.value
          nextByte = bytes.end
          return result
        })
        previousRunEnd = nextByte
        if (samples.length && (trackDataEnd === undefined || nextByte > trackDataEnd)) trackDataEnd = nextByte
        return { start, end: nextByte, addressSource, samples }
      })
      previousTrackDataEnd = trackDataEnd ?? previousTrackDataEnd ?? baseDataOffset
      if (track.emptyDuration) {
        if (runs.length) throw new RangeError('An empty-duration traf cannot contain trun boxes')
        nextDts += inherited(undefined, track.defaults.duration, init?.defaults?.duration, 'duration', track.trackId).value
      }
      lastDecodeEnd.set(track.trackId, nextDts)
      return {
        trackId: track.trackId, timescale: init?.timescale, handler: init?.handler,
        baseDataOffset, baseSource, decodeTime, decodeEnd: nextDts, decodeSource, runs,
      }
    })
    return { sequence: fragment.sequence, offset: fragment.offset, tracks }
  })
  occupied.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0)
  for (let index = 1; index < occupied.length; index++) {
    if (occupied[index].start < occupied[index - 1].end) throw new RangeError('Resolved sample byte ranges overlap')
  }
  return resolved
}

export interface ContinuityEntry {
  sequence: number
  trackId: number
  start: bigint
  end: bigint
  discontinuity?: boolean
}

export function inspectFragmentContinuity(entries: readonly ContinuityEntry[]) {
  const prior = new Map<number, { end: bigint; sequence: number; seen: Set<number> }>()
  return entries.map(entry => {
    if (entry.end < entry.start) throw new RangeError('Decode end precedes decode start')
    const previous = entry.discontinuity ? undefined : prior.get(entry.trackId)
    const delta = previous ? entry.start - previous.end : 0n
    const seen = previous?.seen ?? new Set<number>()
    const sequence = seen.has(entry.sequence) ? 'duplicate sequence'
      : previous && entry.sequence > previous.sequence + 1 ? 'sequence gap'
      : previous && entry.sequence <= previous.sequence ? 'out-of-order sequence' : 'in order'
    const timing = entry.discontinuity ? 'new timeline' : !previous ? 'initial'
      : delta > 0n ? 'gap' : delta < 0n ? 'overlap' : 'continuous'
    seen.add(entry.sequence)
    const { end, sequence: sequenceNumber } = entry
    prior.set(entry.trackId, { end, sequence: sequenceNumber, seen })
    return { ...entry, expectedStart: previous?.end, delta, sequenceStatus: sequence, timing }
  })
}
