import {
  addRational, divideRational, multiplyRational, rational, roundRational, secondsToTicks, ticksToSeconds, timeBase,
} from '../../data/exactRational.ts'
import type { Rational, RoundingPolicy } from '../../data/exactRational.ts'
import { byteSize, channelCount, pcmMetrics, sampleFrameCount, sampleRateHz } from './pcmModel.ts'
import type { SampleFormat, StorageWidth } from './pcmModel.ts'

function validateDuration(seconds: Rational, label: string, minimumNumerator = 0n) {
  if (seconds.denominator <= 0n || seconds.numerator < minimumNumerator) {
    throw new RangeError(`${label} must be ${minimumNumerator === 0n ? 'nonnegative' : 'positive'} with a positive denominator`)
  }
}

export function sampleClock(rateHz: number) {
  return timeBase(1n, BigInt(sampleRateHz(rateHz)))
}

export function framesToSeconds(frames: bigint, rateHz: number) {
  return ticksToSeconds(sampleFrameCount(frames), sampleClock(rateHz))
}

export function durationToFrames(seconds: Rational, rateHz: number, policy: RoundingPolicy) {
  validateDuration(seconds, 'Duration')
  return secondsToTicks(seconds, sampleClock(rateHz), policy)
}

export function pcmStorage(frames: bigint, rateHz: number, channels: number, storageBits: StorageWidth) {
  const format: SampleFormat = storageBits === 64
    ? { kind: 'float', storageBits }
    : { kind: 'signed', storageBits, validBits: storageBits }
  return pcmMetrics(sampleFrameCount(frames), sampleRateHz(rateHz), channelCount(channels), format)
}

/** Packed and contiguous planar PCM with no alignment, plane padding, or headers. Channels are zero-based. */
export function channelMemory(
  frames: bigint, channels: number, storageBits: StorageWidth,
  frameIndex: bigint, channelIndex: bigint, baseByte: bigint,
) {
  const { bytesPerSample, bytesPerFrame, totalBytes } = pcmStorage(frames, 1, channels, storageBits)
  byteSize(baseByte)
  if (frameIndex < 0n || frameIndex >= frames) throw new RangeError('Frame index must be inside the buffer')
  if (channelIndex < 0n || channelIndex >= BigInt(channels)) throw new RangeError('Channel index must be inside the buffer')
  const planeBytes = frames * bytesPerSample
  return {
    planeBytes, totalBytes, bytesPerSample,
    packed: baseByte + frameIndex * bytesPerFrame + channelIndex * bytesPerSample,
    planar: baseByte + channelIndex * planeBytes + frameIndex * bytesPerSample,
  }
}

export function averageEncodedBitrate(payloadBytes: bigint, seconds: Rational) {
  validateDuration(seconds, 'Duration', 1n)
  return divideRational(rational(8n * byteSize(payloadBytes)), seconds)
}

export function frameCadence(framesPerUnit: bigint, rateHz: number) {
  if (framesPerUnit < 1n) throw new RangeError('Sample frames per unit must be positive')
  const seconds = framesToSeconds(framesPerUnit, rateHz)
  return { seconds, unitsPerSecond: divideRational(rational(1n), seconds) }
}

export function resampleRatio(inputRateHz: number, outputRateHz: number) {
  return divideRational(sampleClock(inputRateHz), sampleClock(outputRateHz))
}

/** A positive ppm clock gains cycles versus nominal over a reference-clock interval. */
export function clockDrift(rateHz: number, elapsedSeconds: Rational, ppm: Rational) {
  validateDuration(elapsedSeconds, 'Elapsed time')
  const nominalRate = rational(BigInt(sampleRateHz(rateHz)))
  const relativeError = divideRational(ppm, rational(1_000_000n))
  const speed = addRational(rational(1n), relativeError)
  if (speed.numerator <= 0n) throw new RangeError('Actual clock rate must be positive')
  const errorSeconds = multiplyRational(elapsedSeconds, relativeError)
  return {
    actualRate: multiplyRational(nominalRate, speed),
    excessFrames: multiplyRational(errorSeconds, nominalRate),
    errorSeconds,
  }
}

/** Compare rounding each increment with independently rounding the total from the origin. */
export function cumulativeRounding(
  secondsPerStep: Rational, steps: bigint, base: Rational, policy: RoundingPolicy,
) {
  sampleFrameCount(steps)
  validateDuration(secondsPerStep, 'Step duration', 1n)
  const step = secondsToTicks(secondsPerStep, base, policy)
  const total = secondsToTicks(multiplyRational(secondsPerStep, rational(steps)), base, policy)
  const repeatedTicks = step.ticks * steps
  const repeatedErrorTicks = multiplyRational(step.errorTicks, rational(steps))
  return {
    step, total, repeatedTicks, repeatedErrorTicks,
    repeatedErrorSeconds: multiplyRational(step.errorSeconds, rational(steps)),
  }
}

/** Whole-unit boundaries on a zero-origin grid with a fixed decoded duration per unit. */
export function segmentAlignment(
  targetSeconds: Rational, boundaryIndex: bigint, framesPerUnit: bigint, rateHz: number, policy: RoundingPolicy,
) {
  if (boundaryIndex <= 0n) throw new RangeError('Boundary index must be at least 1')
  const unitSeconds = frameCadence(framesPerUnit, rateHz).seconds
  const timing = cumulativeRounding(targetSeconds, boundaryIndex, unitSeconds, policy)
  const previousUnits = roundRational(multiplyRational(timing.step.exactTicks, rational(boundaryIndex - 1n)), policy)
  return {
    idealUnitsPerSegment: timing.step.exactTicks,
    idealBoundarySeconds: multiplyRational(targetSeconds, rational(boundaryIndex)),
    fixedUnitsThisSegment: timing.step.ticks,
    timelineUnitsThisSegment: timing.total.ticks - previousUnits,
    fixedBoundaryFrames: timing.repeatedTicks * framesPerUnit,
    timelineBoundaryFrames: timing.total.ticks * framesPerUnit,
    fixedErrorSeconds: timing.repeatedErrorSeconds,
    timelineErrorSeconds: timing.total.errorSeconds,
  }
}

export function amplitudeDb(magnitude: number, reference: number) {
  if (!Number.isFinite(magnitude) || magnitude < 0) throw new RangeError('Magnitude must be finite and nonnegative')
  if (!Number.isFinite(reference) || reference <= 0) throw new RangeError('Reference must be finite and positive')
  return 20 * (Math.log10(magnitude) - Math.log10(reference))
}

/** Sample peak and window RMS for one channel. The reference for dBFS is normalized full-scale peak = 1. */
export function pcmLevels(samples: readonly number[], reference: number) {
  if (!samples.length || samples.some((sample) => !Number.isFinite(sample))) throw new RangeError('Enter finite sample amplitudes')
  const peak = samples.reduce((maximum, sample) => Math.max(maximum, Math.abs(sample)), 0)
  const rms = peak === 0 ? 0 : peak * Math.sqrt(samples.reduce((sum, sample) => sum + (sample / peak) ** 2, 0) / samples.length)
  return { peak, rms, peakDb: amplitudeDb(peak, reference), rmsDb: amplitudeDb(rms, reference), peakDbfs: amplitudeDb(peak, 1), rmsDbfs: amplitudeDb(rms, 1) }
}

export function dynamicRangeDb(maximum: number, minimum: number) {
  if (maximum < minimum) throw new RangeError('Maximum must be at least the minimum')
  return amplitudeDb(maximum, minimum)
}
