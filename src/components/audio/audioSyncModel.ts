import { addRational, multiplyRational, rational, roundRational } from '../../data/exactRational.ts'
import type { Rational } from '../../data/exactRational.ts'
import { videoClockRates } from './audioTimingModel.ts'
import type { VideoClockRate } from './audioTimingModel.ts'

function gcd(a: bigint, b: bigint): bigint {
  return b === 0n ? a : gcd(b, a % b)
}

function lcm(a: bigint, b: bigint) {
  return a / gcd(a, b) * b
}

function positiveMod(value: bigint, modulus: bigint) {
  return (value % modulus + modulus) % modulus
}

function inverse(value: bigint, modulus: bigint) {
  let [previous, current] = [modulus, value % modulus]
  let [previousFactor, currentFactor] = [0n, 1n]
  while (current !== 0n) {
    const quotient = previous / current
    const remainder = previous % current
    const nextFactor = previousFactor - quotient * currentFactor
    previous = current
    current = remainder
    previousFactor = currentFactor
    currentFactor = nextFactor
  }
  return positiveMod(previousFactor, modulus)
}

export function audioVideoGrid(sampleRate: bigint, framesPerUnit: bigint, rate: VideoClockRate, audioOrigin: Rational, videoOrigin: Rational) {
  if (sampleRate <= 0n || framesPerUnit <= 0n) throw new RangeError('Use a positive sample rate and unit size')
  const [numerator, denominator] = videoClockRates[rate]
  const audioPeriod = rational(framesPerUnit, sampleRate)
  const videoPeriod = rational(denominator, numerator)
  const scale = [audioPeriod, videoPeriod, audioOrigin, videoOrigin].reduce((ticks, value) => lcm(ticks, value.denominator), 1n)
  const ticks = (value: Rational) => value.numerator * (scale / value.denominator)
  const a = ticks(audioPeriod)
  const v = ticks(videoPeriod)
  const a0 = ticks(audioOrigin)
  const v0 = ticks(videoOrigin)
  const difference = v0 - a0
  const divisor = gcd(a, v)
  const periods = { audioPeriod, videoPeriod }
  if (difference % divisor !== 0n) return { ...periods, boundary: undefined }

  // Solve a*n = v0-a0 mod v, then advance to the first solution on both grids.
  const modulus = v / divisor
  const n = positiveMod(difference / divisor * inverse(a / divisor, modulus), modulus)
  const stride = lcm(a, v)
  const representative = a0 + n * a
  const lowerBound = a0 > v0 ? a0 : v0
  const first = representative + stride * roundRational(rational(lowerBound - representative, stride), 'ceil')
  return {
    ...periods,
    boundary: { first: rational(first, scale), period: rational(stride, scale), audioIndex: (first - a0) / a, videoIndex: (first - v0) / v },
  }
}

/** Clock error means indicated device time minus ideal reference time. */
export function independentClockError(elapsed: Rational, offset: Rational, ppm: bigint, sampleRate: bigint, videoRate: VideoClockRate) {
  const [videoNumerator, videoDenominator] = videoClockRates[videoRate]
  const error = addRational(offset, multiplyRational(elapsed, rational(ppm, 1000000n)))
  return {
    error, milliseconds: multiplyRational(error, rational(1000n)),
    audioFrames: multiplyRational(error, rational(sampleRate)),
    videoFrames: multiplyRational(error, rational(videoNumerator, videoDenominator)),
  }
}

export interface PlaybackSettings {
  networkMs: number
  earlyBufferMs: number
  jitterMs: number
  outputMs: number
  driftPpm: number
}

export const playbackCallbackMs = 10
export const playbackSampleRate = 48000
const pcmPerPacket = 960
const audioPacketMs = 20
const videoFrameMs = 40
const pcmPerMs = playbackSampleRate / 1000
const durationMs = 1200
const audioDecodeMs = 10
const videoDecodeMs = 15

export function displayAtDeadline(frames: readonly { id: number; ptsFrames: number; readyMs: number }[], previous: number, deadlineMs: number, masterFrames: number) {
  let next = previous
  for (const frame of frames) {
    if (frame.id > next && frame.ptsFrames <= masterFrames && frame.readyMs <= deadlineMs) next = frame.id
  }
  const dropped = Math.max(0, next - previous - 1)
  return { next, dropped, action: next === previous ? previous < 0 ? 'Wait' : 'Repeat' : dropped > 0 ? 'Drop and show' : 'Show' }
}

/** Simulate callbacks on a monotonic reference clock; sample counts remain integers. */
export function simulatePlayback(settings: PlaybackSettings) {
  const { networkMs, earlyBufferMs, jitterMs, outputMs, driftPpm } = settings
  if (!Object.values(settings).every(Number.isSafeInteger) || networkMs < 0 || earlyBufferMs < 0 || jitterMs < 0 || outputMs < 0 || Math.abs(driftPpm) > 500000) {
    throw new RangeError('Use nonnegative whole-millisecond delays and drift within ±500000 ppm')
  }
  const arrival = (index: number, period: number, phase: number) => {
    const displacement = [2, -1, 0, -2, 1, 2, -2][(index + phase) % 7]
    return index * period + Math.max(0, networkMs + Math.trunc(jitterMs * displacement / 2))
  }
  const encoded = new Set<number>()
  const decoded = new Set<number>()
  const audio = Array.from({ length: durationMs / audioPacketMs + 1 }, (_, id) => ({ id, arrives: arrival(id, audioPacketMs, 0) })).sort((a, b) => a.arrives - b.arrives)
  const video = Array.from({ length: durationMs / videoFrameMs + 1 }, (_, id) => ({
    id, ptsFrames: id * videoFrameMs * pcmPerMs, readyMs: arrival(id, videoFrameMs, 3) + videoDecodeMs,
  }))
  const firstCallback = Math.ceil((networkMs + earlyBufferMs) / playbackCallbackMs) * playbackCallbackMs
  let arrivalIndex = 0
  let nextPacket = 0
  let job: { id: number; ready: number } | undefined
  let previousConsumption = 0
  let lastVideo = -1
  let silenceTotal = 0
  return Array.from({ length: durationMs / playbackCallbackMs + 1 }, (_, index) => {
    const now = index * playbackCallbackMs
    while (audio[arrivalIndex]?.arrives <= now) encoded.add(audio[arrivalIndex++].id)
    if (job && job.ready <= now) {
      decoded.add(job.id)
      job = undefined
    }
    if (!job && encoded.delete(nextPacket)) job = { id: nextPacket++, ready: now + audioDecodeMs }

    const active = now >= firstCallback
    const elapsed = active ? now - firstCallback : 0
    const consumed = Math.floor(elapsed * pcmPerMs * (1000000 + driftPpm) / 1000000)
    let delivered = 0
    for (const id of decoded) {
      const start = id * pcmPerPacket
      const end = start + pcmPerPacket
      delivered += Math.max(0, Math.min(end, consumed) - Math.max(start, previousConsumption))
      if (end <= consumed) decoded.delete(id)
    }
    const callbackFrames = consumed - previousConsumption
    const silence = callbackFrames - delivered
    silenceTotal += silence
    previousConsumption = consumed
    const decodedFrames = [...decoded].reduce((frames, id) => frames + Math.max(0, (id + 1) * pcmPerPacket - Math.max(id * pcmPerPacket, consumed)), 0)
    const masterFrames = active ? consumed - outputMs * pcmPerMs : -1
    const screen = displayAtDeadline(video, lastVideo, now, masterFrames)
    lastVideo = screen.next
    return {
      now, encodedPackets: encoded.size, inDecoder: job?.id, decodedFrames, callbackFrames, delivered, silence,
      silenceTotal, consumed, masterFrames, shown: lastVideo, dropped: screen.dropped, action: screen.action,
    }
  })
}
