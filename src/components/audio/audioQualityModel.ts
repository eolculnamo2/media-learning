import { amplitudeDb, pcmLevels } from './audioMathModel.ts'
import { quantizeSignedPcm } from './pcmModel.ts'

export const qualityRateHz = 48_000

export function compareEqualPeak(peak: number, activeFrames: number) {
  if (!Number.isFinite(peak) || peak <= 0 || peak > 1) throw new RangeError('Peak must be above 0 and at most 1')
  if (!Number.isInteger(activeFrames) || activeFrames < 1 || activeFrames > 16) throw new RangeError('Pulse length must be 1 to 16 frames')

  const sine = Array.from({ length: 16 }, (_, index) => peak * Math.cos(2 * Math.PI * index / 16))
  const square = sine.map((_, index) => index < 8 ? peak : -peak)
  const pulse = sine.map((_, index) => index < activeFrames ? peak : 0)
  return { sine, square, pulse, levels: [sine, square, pulse].map((signal) => pcmLevels(signal, 1)) }
}

const phaseTone = (frame: number, phase: number) => 0.8 * Math.SQRT2 * Math.cos(Math.PI * frame / 2 + Math.PI / 4 + phase)

export function analyzeHeadroom(gainDb: number, secondInputGain: number, secondInputPhaseDegrees: number, bits: number) {
  if (!Number.isFinite(gainDb) || gainDb < -48 || gainDb > 24) throw new RangeError('Gain must be −48 to +24 dB')
  if (!Number.isFinite(secondInputGain) || secondInputGain < 0 || secondInputGain > 1) throw new RangeError('Second input gain must be 0 to 1')
  if (!Number.isFinite(secondInputPhaseDegrees) || secondInputPhaseDegrees < 0 || secondInputPhaseDegrees > 360) {
    throw new RangeError('Phase must be 0 to 360 degrees')
  }
  if (bits !== 16 && bits !== 24) throw new RangeError('Signed output precision must be 16 or 24 bits')

  const gain = 10 ** (gainDb / 20)
  const phase = secondInputPhaseDegrees * Math.PI / 180
  const scale = 2 ** (bits - 1)
  const mixedAt = (frame: number) => gain * (phaseTone(frame, 0) + secondInputGain * phaseTone(frame, phase))
  const samples = Array.from({ length: 12 }, (_, frame) => {
    const first = phaseTone(frame, 0)
    const second = secondInputGain * phaseTone(frame, phase)
    const mixed = mixedAt(frame)
    const saturated = quantizeSignedPcm(mixed, bits)
    const roundedCode = Math.round(mixed * scale)
    const wrappedCode = Number(BigInt.asIntN(bits, BigInt(roundedCode)))
    return { frame, first, second, mixed, saturated, roundedCode, wrappedCode, wrapped: wrappedCode / scale }
  })

  // Evaluate the known continuous fixture directly at quarter-frame positions.
  const quarterGrid = Array.from({ length: 4 * (samples.length - 1) + 1 }, (_, index) => ({
    frame: index / 4,
    mixed: mixedAt(index / 4),
  }))
  const sampleLevel = pcmLevels(samples.map(({ mixed }) => mixed), 1)
  const quarterGridPeak = quarterGrid.reduce((peak, point) => Math.max(peak, Math.abs(point.mixed)), 0)
  return {
    samples,
    quarterGrid,
    sampleLevel,
    quarterGridPeak,
    quarterGridDbfs: amplitudeDb(quarterGridPeak, 1),
    clippedFrames: samples.filter(({ saturated }) => saturated.clipped).length,
  }
}
