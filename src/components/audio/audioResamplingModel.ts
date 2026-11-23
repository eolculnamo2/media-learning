import { rational } from '../../data/exactRational.ts'

export type ResamplingMethod = 'nearest' | 'linear' | 'windowedSinc'

export interface ResamplerSettings {
  inputRateHz: number
  outputRateHz: number
  method: ResamplingMethod
  /** Half-width in input frames. Used only for windowed sinc. */
  radius?: number
}

export function resamplingRatio(inputRateHz: number, outputRateHz: number) {
  if (![inputRateHz, outputRateHz].every(rate => Number.isSafeInteger(rate) && rate >= 1 && rate <= 384000)) {
    throw new RangeError('Use whole sample rates from 1 to 384,000 Hz')
  }
  const { numerator, denominator } = rational(BigInt(outputRateHz), BigInt(inputRateHz))
  return { up: Number(numerator), down: Number(denominator) }
}

/**
 * Mono sample values, with position measured in input frames from a common zero.
 * Output frame j is at j × down/up. Zero-extend finite input at both ends and
 * emit only centers within its half-open duration, even during the final drain.
 */
export function createAudioResampler({ inputRateHz, outputRateHz, method, radius = 24 }: ResamplerSettings) {
  const { up, down } = resamplingRatio(inputRateHz, outputRateHz)
  if (up > 64 * down || down > 64 * up) throw new RangeError('Use a rate ratio from 1/64 to 64')
  if (!Number.isInteger(radius) || radius < 2 || radius > 64) throw new RangeError('Use a sinc radius from 2 to 64 input frames')
  if (method !== 'nearest' && method !== 'linear' && method !== 'windowedSinc') throw new RangeError('Unknown interpolation method')

  const cutoff = 0.9 * Math.min(1, up / down)
  let buffer: number[] = []
  let firstBuffered = 0
  let received = 0
  let emitted = 0
  let index = 0
  let phase = 0
  let ended = false

  function support() {
    if (method === 'windowedSinc') return { first: index - radius + 1, last: index + radius }
    if (method === 'linear') return { first: index, last: index + Number(phase !== 0) }
    const nearest = index + Number(phase * 2 >= up)
    return { first: nearest, last: nearest }
  }

  function sample(at: number) {
    return buffer[at - firstBuffered] ?? 0
  }

  function interpolate(first: number, last: number) {
    const fraction = phase / up
    if (method === 'nearest') return sample(first)
    if (method === 'linear') return (1 - fraction) * sample(first) + fraction * sample(last)

    let sum = 0
    let weightSum = 0
    for (let at = first; at <= last; at++) {
      const distance = index - at + fraction
      const angle = Math.PI * cutoff * distance
      const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / radius)
      const weight = cutoff * (angle === 0 ? 1 : Math.sin(angle) / angle) * window
      sum += weight * sample(at)
      weightSum += weight
    }
    return sum / weightSum
  }

  function drain() {
    const output: number[] = []
    while (index < received) {
      const { first, last } = support()
      if (!ended && last >= received) break
      output.push(interpolate(first, last))
      const nextPhase = phase + down
      index += Math.floor(nextPhase / up)
      phase = nextPhase % up
    }
    emitted += output.length
    const keepFrom = ended ? received : Math.min(received, Math.max(0, support().first))
    buffer = buffer.slice(keepFrom - firstBuffered)
    firstBuffered = keepFrom
    return output
  }

  return {
    push(input: ArrayLike<number>) {
      if (ended) throw new Error('The resampler has already been flushed')
      if (!Number.isSafeInteger(input.length) || input.length < 0 || input.length > 16384
        || received + input.length > Math.floor(Number.MAX_SAFE_INTEGER / 64)) {
        throw new RangeError('Use blocks of at most 16,384 input frames and safe stream counts')
      }
      const block = Array.from(input)
      if (!block.every(Number.isFinite)) throw new RangeError('Input samples must be finite')
      buffer = buffer.concat(block)
      received += block.length
      return drain()
    },
    flush() {
      if (ended) return []
      ended = true
      return drain()
    },
    snapshot() {
      const historyFrames = Math.max(0, Math.min(index, received) - firstBuffered)
      const finiteOutputCount = Number((BigInt(received) * BigInt(up) + BigInt(down - 1)) / BigInt(down))
      return {
        received, emitted, firstBuffered, historyFrames, bufferedAheadFrames: buffer.length - historyFrames,
        delayedOutputFrames: finiteOutputCount - emitted, ended,
        index, phase, phaseDenominator: up, nextSupport: support(),
      }
    },
  }
}

export const clockStepSeconds = 0.1
export const clockCorrectionLimitPpm = 500
export const clockCorrectionSlewPpm = 25
export const clockCorrectionGain = 4
const ppmScale = 1000000

export interface ClockCorrectionSettings {
  nominalRateHz: number
  sourcePpm: number
  sinkPpm: number
  capacityFrames: number
  targetFrames: number
  steps: number
  correction: boolean
}

/** Whole frames counted from a shared zero at exact 100 ms boundaries. */
export function simulateClockCorrection(settings: ClockCorrectionSettings) {
  const { nominalRateHz, sourcePpm, sinkPpm, capacityFrames, targetFrames, steps, correction } = settings
  if (![nominalRateHz, sourcePpm, sinkPpm, capacityFrames, targetFrames, steps].every(Number.isSafeInteger)
    || nominalRateHz < 10 || nominalRateHz > 384000 || nominalRateHz % 10 !== 0
    || Math.abs(sourcePpm) > 5000 || Math.abs(sinkPpm) > 5000
    || capacityFrames < 2 || capacityFrames > nominalRateHz || targetFrames < 1 || targetFrames >= capacityFrames
    || steps < 0 || steps > 6000) {
    throw new RangeError('Use a rate divisible by 10, clocks within ±5,000 ppm, a target inside the queue and 0 to 6,000 steps')
  }

  const framesPerStep = nominalRateHz / 10
  const clampPpm = (value: number, bound: number) => Math.max(-bound, Math.min(bound, value))
  let occupancy = targetFrames
  let correctionPpm = 0
  let phaseMillionths = 0
  let totalUnderrun = 0
  let totalOverrun = 0
  let previousProduced = 0
  let previousSink = 0
  const ticks = (step: number, ppm: number) => Math.floor(step * framesPerStep * (ppmScale + ppm) / ppmScale)

  return Array.from({ length: steps + 1 }, (_, step) => {
    const produced = ticks(step, sourcePpm)
    const sinkTotal = ticks(step, sinkPpm)
    const incoming = produced - previousProduced
    const sinkFrames = sinkTotal - previousSink
    const goal = correction ? clampPpm(clockCorrectionGain * (occupancy - targetFrames), clockCorrectionLimitPpm) : 0
    correctionPpm += clampPpm(goal - correctionPpm, clockCorrectionSlewPpm)
    const plannedMillionths = sinkFrames * (ppmScale + correctionPpm) + phaseMillionths
    const demand = Math.floor(plannedMillionths / ppmScale)
    phaseMillionths = plannedMillionths % ppmScale
    const net = occupancy + incoming - demand
    const underrun = Math.max(0, -net)
    const overrun = Math.max(0, net - capacityFrames)
    occupancy = net + underrun - overrun
    totalUnderrun += underrun
    totalOverrun += overrun
    previousProduced = produced
    previousSink = sinkTotal

    return {
      step, seconds: step / 10, occupancy, correctionPpm, incoming, sinkFrames, demand, underrun, overrun,
      totalUnderrun, totalOverrun, phaseMillionths, clockErrorFrames: step * framesPerStep * (sourcePpm - sinkPpm) / ppmScale,
    }
  })
}
