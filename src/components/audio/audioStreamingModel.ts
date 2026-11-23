import { rational, roundRational, subtractRational } from '../../data/exactRational.ts'
import { videoClockRates } from './audioTimingModel.ts'
import type { VideoClockRate } from './audioTimingModel.ts'

export const aacSampleRate = 48_000n
export const aacUnitSamples = 1024n
export const targetSegmentSeconds = 2n
export const idealSegmentUnits = rational(targetSegmentSeconds * aacSampleRate, aacUnitSamples)

export const alignmentPolicies = {
  floor: 'Fixed 93 units',
  ceil: 'Fixed 94 units',
  cumulative: 'Nearest cumulative boundary',
} as const

type AlignmentPolicy = keyof typeof alignmentPolicies

function boundaryUnits(index: bigint, policy: AlignmentPolicy) {
  if (policy === 'floor') return index * 93n
  if (policy === 'ceil') return index * 94n
  return roundRational(rational(index * idealSegmentUnits.numerator, idealSegmentUnits.denominator), 'nearest-away')
}

/** Media ticks and PCM samples coincide in this 48 kHz AAC-LC model. */
export function audioSegment(index: bigint, policy: AlignmentPolicy, videoRate: VideoClockRate, restartAt?: bigint) {
  if (index < 1n || (restartAt !== undefined && restartAt < 1n)) throw new RangeError('Use positive segment numbers')
  const globalStart = boundaryUnits(index - 1n, policy) * aacUnitSamples
  const globalEnd = boundaryUnits(index, policy) * aacUnitSamples
  const durationTicks = globalEnd - globalStart
  const targetEnd = index * targetSegmentSeconds
  const restarted = restartAt !== undefined && index >= restartAt
  const mappingOffset = restarted ? boundaryUnits(restartAt - 1n, policy) * aacUnitSamples : 0n
  const tfdt = globalStart - mappingOffset
  const [numerator, denominator] = videoClockRates[videoRate]
  const videoFrame = roundRational(rational(targetEnd * numerator, denominator), 'nearest-away')
  return {
    targetEnd, globalStart, globalEnd, durationTicks, tfdt, mappingOffset, videoFrame,
    startsNewTimeline: index === restartAt,
    unitCount: durationTicks / aacUnitSamples,
    audioEnd: rational(globalEnd, aacSampleRate),
    videoEnd: rational(videoFrame * denominator, numerator),
    error: rational(globalEnd - targetEnd * aacSampleRate, aacSampleRate),
    duration: rational(durationTicks, aacSampleRate),
  }
}

const initial = { codec: 'mp4a.40.2', rate: 48000, layout: 'stereo', bitrate: 96, setup: 'ASC', discardFrames: 0, preparation: 'Reuse the existing AAC configuration.' }
export const switchTargets = {
  bitrate: { ...initial, bitrate: 160 },
  rate: { ...initial, rate: 44100, discardFrames: 1024, preparation: 'Supply the 44.1 kHz AAC configuration and discard the modeled priming interval.' },
  codec: { ...initial, codec: 'opus', setup: 'dOps', discardFrames: 3840, preparation: 'Initialize Opus, decode from the modeled 80 ms preroll position, and discard output before the switch.' },
  layout: { ...initial, layout: '5.1', bitrate: 256, discardFrames: 1024, preparation: 'Supply the multichannel AAC configuration, apply priming, and reconfigure downstream channel mapping.' },
} as const

export function audioSwitch(target: keyof typeof switchTargets, rawOffsetMs: bigint, prepared: boolean) {
  const next = switchTargets[target]
  const rawOffset = rational(rawOffsetMs, 1000n)
  const discarded = rational(prepared ? BigInt(next.discardFrames) : 0n, BigInt(next.rate))
  // The target's pre-switch decode interval ends at its intended first PTS.
  const remainingLead = prepared ? rational(0n) : rational(BigInt(next.discardFrames), BigInt(next.rate))
  const presentedOffset = subtractRational(rawOffset, remainingLead)
  return {
    initial, next, presentedOffset, discarded,
    changesConfig: initial.codec !== next.codec || initial.rate !== next.rate || initial.layout !== next.layout,
    continuity: presentedOffset.numerator === 0n ? 'Aligned' : presentedOffset.numerator > 0n ? 'Gap' : 'Overlap',
  }
}
