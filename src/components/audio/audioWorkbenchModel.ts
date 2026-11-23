import { formatFraction, rational, roundRational, subtractRational } from '../../data/exactRational.ts'
import { audioVideoGrid, independentClockError } from './audioSyncModel.ts'
import { videoClockRates } from './audioTimingModel.ts'
import { concatenateTrimmedClips, fixedUnitTrimTimeline } from './audioTrimModel.ts'
import { playbackDeviceDefaults, simulatePlaybackDevice } from './audioPlaybackModel.ts'
import { latencyBudget, latencyDefaults } from './audioPerformanceModel.ts'
import { throughputFormats } from './audioPerformanceModel.ts'
import { pcmMemory } from './pcmMemory.ts'
import { inspectPcmWord, pcmValueToWord, quantizeSignedPcm } from './pcmModel.ts'
import { buildMp4SampleIndex } from './mp4SampleTable.ts'
import { inspectFragmentContinuity, resolveMovieFragments } from './mp4FragmentModel.ts'
import { oneSidedSpectrum } from './dftSpectrum.ts'
import { radix2Fft } from './frequencyTransforms.ts'
import { validateWorkbenchConfig, workbenchCodecs, workbenchLayouts } from './audioWorkbenchConfig.ts'
import type { WorkbenchConfig } from './audioWorkbenchConfig.ts'

export const workbenchLimits = { plotFrames: 256, tableEntries: 12, callbacks: 48 } as const
export type WorkbenchSelection = { kind: 'source' | 'unit' | 'segment' | 'clip' | 'callback'; index: number }
  | { kind: 'bin'; index: number; windowStart: number }
type FrameRange = { start: bigint; end: bigint }

const min = (a: bigint, b: bigint) => a < b ? a : b
const max = (a: bigint, b: bigint) => a > b ? a : b
const rangeLength = ({ start, end }: FrameRange) => end - start

function intersection(a: FrameRange, b: FrameRange): FrameRange | undefined {
  const start = max(a.start, b.start)
  const end = min(a.end, b.end)
  return start < end ? { start, end } : undefined
}

function signalValue(signal: WorkbenchConfig['signal'], index: bigint, channel: number, rate: number) {
  if (signal === 'impulse') return (index + BigInt(channel) * 7n) % BigInt(rate / 20) === 0n ? 0.8 : 0
  const time = Number(index) / rate
  const phase = channel * Math.PI / 6
  if (signal === 'music') {
    return 0.37 * Math.sin(2 * Math.PI * 440 * time + phase)
      + 0.19 * Math.sin(2 * Math.PI * 880 * time - phase)
      + 0.12 * Math.sin(2 * Math.PI * 1320 * time)
  }
  return 0.7 * Math.sin(2 * Math.PI * 1000 * time + phase)
}

function requireIndex(index: bigint, size: bigint) {
  if (index < 0n || index >= size) throw new RangeError('Select an index inside the current configuration.')
}

export function buildAudioWorkbench(config: WorkbenchConfig) {
  validateWorkbenchConfig(config)
  const [videoNumerator, videoDenominator] = videoClockRates[config.videoRate]
  const { rateHz, delay, padding, unitFrames, durationMs, timescale, segmentMs, codec, kbps } = config
  const rate = BigInt(rateHz)
  const block = BigInt(unitFrames)
  const mediaScale = BigInt(timescale)
  const frontDiscard = BigInt(delay)
  const endingMinimum = BigInt(padding)
  const sourceFrames = rate * BigInt(durationMs) / 1000n
  const channels = workbenchLayouts[config.layout].order
  const format = throughputFormats[config.format].format
  const memory = pcmMemory({ layout: config.memory, backing: 'shared-buffer', channels: channels.length, frames: sourceFrames, format, alignmentBytes: 1n, baseByte: 0n })
  const isPcm = codec === 'pcm'
  const pcmBytesPerFrame = BigInt(channels.length) * memory.storageBytes
  const modeBitrate = isPcm ? pcmBytesPerFrame * rate * 8n : BigInt(kbps) * 1000n

  let decodeCursor = 0n
  let unitCursor = 0n
  let sourceCursor = 0n
  const clips = Array.from({ length: config.clips }, (_, index) => {
    const sourceEnd = sourceFrames * BigInt(index + 1) / BigInt(config.clips)
    const length = sourceEnd - sourceCursor
    const full = fixedUnitTrimTimeline(length + endingMinimum, frontDiscard, isPcm ? 1n : block)
    const decodedFrames = full.decodedFrames
    const unitCount = (decodedFrames + block - 1n) / block
    const clip = {
      index, decodedFrames, units: { start: unitCursor, end: unitCursor + unitCount },
      decode: { start: decodeCursor, end: decodeCursor + decodedFrames },
      source: { start: sourceCursor, end: sourceEnd },
      intended: { start: frontDiscard, end: frontDiscard + length },
    }
    sourceCursor = sourceEnd
    decodeCursor = clip.decode.end
    unitCursor = clip.units.end
    return clip
  })
  const totalUnits = unitCursor
  const totalDecoded = decodeCursor
  const trim = concatenateTrimmedClips(clips, 'full')
  const mediaTick = (frames: bigint) => roundRational(rational(frames * mediaScale, rate), 'nearest-even')
  const payloadByte = (frame: bigint) => frame * modeBitrate / (rate * 8n)
  const toSeconds = (frame: bigint) => rational(frame, rate)

  function unit(index: bigint) {
    requireIndex(index, totalUnits)
    const clip = clips.find(({ units }) => units.start <= index && index < units.end)!
    const start = clip.decode.start + (index - clip.units.start) * block
    const end = min(start + block, clip.decode.end)
    const retained = intersection({ start, end }, {
      start: clip.decode.start + clip.intended.start, end: clip.decode.start + clip.intended.end,
    })
    const source = retained && {
      start: clip.source.start + retained.start - clip.decode.start - clip.intended.start,
      end: clip.source.start + retained.end - clip.decode.start - clip.intended.start,
    }
    const dts = mediaTick(start)
    return {
      index, clip: clip.index, decoded: { start, end }, source, dts, pts: dts, duration: mediaTick(end) - dts,
      bytes: { start: payloadByte(start), end: payloadByte(end) },
    }
  }

  function unitAtSource(frame: bigint) {
    requireIndex(frame, sourceFrames)
    const clip = clips.find(({ source }) => source.start <= frame && frame < source.end)!
    return clip.units.start + (frame - clip.source.start + clip.intended.start) / block
  }

  // Origins are zero on the synthetic decode grid. Quantize cumulative target
  // times to access-unit ordinals; a segment always has at least one unit.
  const idealUnits = rational(BigInt(segmentMs) * rate, 1000n * block)
  const stride = idealUnits.numerator < idealUnits.denominator ? rational(1n) : idealUnits
  function unitAtBoundary(index: bigint) {
    return min(totalUnits, roundRational(rational(index * stride.numerator, stride.denominator), 'nearest-even'))
  }
  const wholeSegmentCount = (totalUnits * stride.denominator + stride.numerator - 1n) / stride.numerator
  const segmentCount = unitAtBoundary(wholeSegmentCount - 1n) === totalUnits ? wholeSegmentCount - 1n : wholeSegmentCount

  function segment(index: bigint) {
    requireIndex(index, segmentCount)
    const startUnit = unitAtBoundary(index)
    const endUnit = unitAtBoundary(index + 1n)
    const first = unit(startUnit)
    const last = unit(endUnit - 1n)
    const endTick = last.dts + last.duration
    const requestedStart = rational(index * BigInt(segmentMs), 1000n)
    const decodeStart = first.decoded.start
    const decodeEnd = last.decoded.end
    const source = clips.flatMap(clip => {
      const offset = clip.decode.start + clip.intended.start
      const retained = intersection({ start: decodeStart, end: decodeEnd }, { start: offset, end: offset + rangeLength(clip.source) })
      return retained ? [{ start: clip.source.start + retained.start - offset, end: clip.source.start + retained.end - offset }] : []
    })
    return {
      index, units: { start: startUnit, end: endUnit }, startTick: first.dts, endTick, requestedStart, source,
      decoded: { start: decodeStart, end: decodeEnd },
      startError: subtractRational(toSeconds(decodeStart), requestedStart),
      bytes: { start: first.bytes.start, end: last.bytes.end },
    }
  }

  function segmentAtUnit(index: bigint) {
    requireIndex(index, totalUnits)
    let first = 0n
    let last = segmentCount
    while (first + 1n < last) {
      const mid = (first + last) / 2n
      if (unitAtBoundary(mid) <= index) first = mid
      else last = mid
    }
    return first
  }

  function neighboring(index: bigint, limit: bigint) {
    const size = BigInt(workbenchLimits.tableEntries)
    const start = max(0n, min(index - size / 2n, limit - size))
    return Array.from({ length: Number(min(limit - start, size)) }, (_, offset) => start + BigInt(offset))
  }

  function sampleTable(index: bigint) {
    const rows = neighboring(index, totalUnits).map(unit)
    if (rows.slice(0, -1).some(row => row.duration === 0n)) return undefined
    const sizes = rows.map(row => Number(rangeLength(row.bytes)))
    const base = rows[0].dts
    const dataStart = rows[0].bytes.start
    const table = buildMp4SampleIndex({
      movieTimescale: timescale, mediaTimescale: timescale,
      descriptions: [{ format: workbenchCodecs[codec].entry, dataReferenceIndex: 1 }],
      dataReferences: [{ selfContained: true }], sizes: { kind: 'stsz', sizes },
      chunkOffsets: { kind: 'co64', entries: [dataStart] },
      stsc: [{ firstChunk: 1, samplesPerChunk: rows.length, descriptionIndex: 1 }],
      stts: rows.map(row => ({ count: 1, delta: Number(row.duration) })),
      mdatPayloads: [{ start: dataStart, end: rows.at(-1)!.bytes.end }],
    })
    return rows.map((row, offset) => {
      const entry = table.sample(offset + 1)
      return { ...entry, index: row.index, dts: base + entry.dts, pts: base + entry.pts }
    })
  }

  function fragmentPreview(selected: ReturnType<typeof segment>, index: bigint) {
    const indices = neighboring(index, totalUnits).filter(item => selected.units.start <= item && item < selected.units.end)
    const rows = indices.map(unit)
    const localStart = rows[0].dts
    const headerStart = selected.bytes.start + (selected.index + 1n) * 128n
    const start = headerStart + rows[0].bytes.start - selected.bytes.start
    const end = start + rows.at(-1)!.bytes.end - rows[0].bytes.start
    const [resolved] = resolveMovieFragments([{
      offset: headerStart - 128n, sequence: Number(selected.index + 1n),
      tracks: [{ trackId: 1, defaultBaseIsMoof: true, decodeTime: localStart, defaults: { descriptionIndex: 1 }, runs: [{
        dataOffset: start - (headerStart - 128n),
        samples: rows.map(row => ({ duration: row.duration, size: rangeLength(row.bytes) })),
      }] }],
    }], new Map([[1, { timescale: mediaScale, handler: 'soun' }]]), [{ start, end }])
    return resolved.tracks[0].runs[0].samples.map((row, offset) => ({ ...row, index: indices[offset] }))
  }

  function continuity(index: bigint) {
    const first = max(0n, index - 1n)
    const entries = (index === 0n ? [0n] : [first, index]).map(ordinal => {
      const item = segment(ordinal)
      return { sequence: Number(ordinal + 1n), trackId: 1, start: item.startTick, end: item.endTick }
    })
    return inspectFragmentContinuity(entries).at(-1)!
  }

  const grid = audioVideoGrid(rate, block, config.videoRate, rational(0n), rational(0n))
  function timestamps(decodedFrame: bigint) {
    const time = toSeconds(decodedFrame)
    const videoIndex = roundRational(rational(decodedFrame * videoNumerator, rate * videoDenominator), 'nearest-even')
    const videoTime = rational(videoIndex * videoDenominator, videoNumerator)
    return {
      audioTime: time, videoIndex, videoTime, error: subtractRational(time, videoTime),
      drift: independentClockError(time, rational(0n), BigInt(config.driftPpm), rate, config.videoRate),
    }
  }

  const sampleWord = (value: number) => pcmValueToWord(
    format.kind === 'float' ? value : quantizeSignedPcm(value, format.validBits).code, format,
  )

  function pcm(frame: bigint, channel: number) {
    const address = memory.address(frame, channel)
    const input = signalValue(config.signal, frame, channel, rateHz)
    const word = sampleWord(input)
    return { address, input, word, code: inspectPcmWord(word, format) }
  }

  function waveform(start: bigint, channel: number) {
    requireIndex(start, sourceFrames)
    const length = Number(min(sourceFrames - start, BigInt(workbenchLimits.plotFrames)))
    return Array.from({ length }, (_, index) => {
      const frame = start + BigInt(index)
      return { frame, value: signalValue(config.signal, frame, channel, rateHz) }
    })
  }

  function spectrum(start: bigint, channel: number) {
    const points = waveform(start, channel)
    const samples = new Float64Array(workbenchLimits.plotFrames)
    points.forEach(({ value }, index) => { samples[index] = inspectPcmWord(sampleWord(value), format).normalized })
    return oneSidedSpectrum(radix2Fft(samples), rateHz)
  }

  const callbackFrames = Math.min(Math.round(rateHz / 100), config.deviceFrames)
  const playback = simulatePlaybackDevice({
    ...playbackDeviceDefaults, sampleRate: rateHz, capacity: config.deviceFrames,
    prefill: Math.min(config.deviceFrames, callbackFrames), producerBlockFrames: callbackFrames,
    callbackFrames, devicePpm: config.driftPpm,
    producerBlocks: 36, maxCallbacks: workbenchLimits.callbacks, overflow: 'backpressure',
  })
  const playbackFrames = (index: number) => BigInt(index < 0 ? playback.initial.writeCursor
    : playback.callbacks[index].beforeRead.writeCursor - playback.callbacks[index].beforeRead.readCursor)
  function latency(index: number) {
    const queued = playbackFrames(index)
    const queueUs = Number(roundRational(rational(queued * 1_000_000n, rate), 'nearest-even'))
    const deviceUs = Number(roundRational(rational(BigInt(callbackFrames) * 1_000_000n, rate), 'nearest-even'))
    const budget = latencyBudget({
      ...latencyDefaults, rateHz, frames: unitFrames, lookaheadUs: codec === 'pcm' ? 0 : latencyDefaults.lookaheadUs,
      playbackUs: queueUs, deviceUs,
    })
    return { budget, queued, queueTime: toSeconds(queued), deviceTime: toSeconds(BigInt(callbackFrames)) }
  }

  function links(selection: WorkbenchSelection) {
    const index = BigInt(selection.index)
    const sourcePoint = selection.kind === 'source' ? index : undefined
    const unitIndex = sourcePoint !== undefined ? unitAtSource(sourcePoint) : selection.kind === 'unit' ? index : undefined
    const selectedUnit = unitIndex === undefined ? undefined : unit(unitIndex)
    const segmentIndex = unitIndex !== undefined ? segmentAtUnit(unitIndex) : selection.kind === 'segment' ? index : undefined
    const selectedSegment = segmentIndex === undefined ? undefined : segment(segmentIndex)
    const clipIndex = selectedUnit?.clip ?? (selection.kind === 'clip' ? selection.index : undefined)
    const selectedClip = clipIndex === undefined ? undefined : clips[clipIndex]
    const decodedPoint = sourcePoint !== undefined && selectedClip
      ? selectedClip.decode.start + selectedClip.intended.start + sourcePoint - selectedClip.source.start : undefined
    const sourceRanges = sourcePoint !== undefined ? [{ start: sourcePoint, end: sourcePoint + 1n }]
      : selectedUnit ? (selectedUnit.source ? [selectedUnit.source] : [])
      : selectedSegment?.source ?? (selectedClip ? [selectedClip.source] : [])
    return { sourcePoint, decodedPoint, selectedUnit, selectedSegment, selectedClip, sourceRanges }
  }

  return {
    config, rate, channels, format, memory, sourceFrames, totalUnits, totalDecoded, segmentCount, modeBitrate, clips, trim, grid,
    unit, segment, sampleTable, fragmentPreview, continuity, timestamps, toSeconds,
    neighboring, pcm, waveform, spectrum, playback, latency, links,
  }
}

export const frameRangeText = (range: FrameRange) => `[${range.start}, ${range.end})`
export const sampleTimeText = (frame: bigint, rate: bigint) => `${formatFraction(rational(frame, rate))} s`
