import {
  addRational, multiplyRational, rational, rescaleTicks, roundRational, subtractRational, timeBase,
} from '../../data/exactRational.ts'
import type { RoundingPolicy } from '../../data/exactRational.ts'

export const videoClockRates = {
  '24': [24n, 1n],
  '25': [25n, 1n],
  '30000/1001': [30_000n, 1001n],
  '30': [30n, 1n],
  '50': [50n, 1n],
  '60000/1001': [60_000n, 1001n],
  '60': [60n, 1n],
} as const

export type VideoClockRate = keyof typeof videoClockRates

export interface TimingUnits {
  sampleRate: bigint
  audioTimescale: bigint
  videoRate: VideoClockRate
}

export function audioTimingBases({ sampleRate, audioTimescale, videoRate }: TimingUnits) {
  const [videoNumerator, videoDenominator] = videoClockRates[videoRate]
  return {
    'PCM frame': timeBase(1n, sampleRate),
    'Audio media tick': timeBase(1n, audioTimescale),
    'Video frame tick': timeBase(videoDenominator, videoNumerator),
    s: timeBase(1n, 1n),
    ms: timeBase(1n, 1000n),
    µs: timeBase(1n, 1_000_000n),
    '90 kHz tick': timeBase(1n, 90_000n),
  }
}

export type TimingUnit = keyof ReturnType<typeof audioTimingBases>

export function convertAudioTime(ticks: bigint, source: TimingUnit, units: TimingUnits, policy: RoundingPolicy) {
  const bases = audioTimingBases(units)
  return (Object.keys(bases) as TimingUnit[]).map(unit => ({
    unit, ...rescaleTicks(ticks, bases[source], bases[unit], policy),
  }))
}

export function compareTimestampAccumulation(
  frameCount: bigint,
  frameSize: bigint,
  sampleRate: bigint,
  targetTicksPerSecond: bigint,
  policy: RoundingPolicy,
  originTicks = 0n,
) {
  if (frameCount < 0n || frameSize <= 0n) throw new RangeError('Use a nonnegative frame count and positive frame size')
  timeBase(1n, targetTicksPerSecond)
  const step = rational(frameSize * targetTicksPerSecond, sampleRate)
  timeBase(1n, sampleRate)
  const relative = multiplyRational(step, rational(frameCount))
  const exact = addRational(rational(originTicks), relative)
  const perFrame = originTicks + frameCount * roundRational(step, policy)
  const cumulative = roundRational(exact, policy)
  // Closed form of adding the exact numerator once per frame, emitting whole
  // ticks and carrying each residual numerator. Round only at the observation.
  const quotient = originTicks + relative.numerator / relative.denominator
  const remainder = rational(relative.numerator % relative.denominator, relative.denominator)
  const carry = roundRational(addRational(rational(quotient), remainder), policy)
  const error = (ticks: bigint) => subtractRational(rational(ticks), exact)
  return { step, exact, perFrame, cumulative, carry, quotient, remainder, perFrameError: error(perFrame), cumulativeError: error(cumulative), carryError: error(carry) }
}
