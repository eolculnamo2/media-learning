const radiansPerDegree = Math.PI / 180
const airReferencePressurePa = 20e-6
export const airSoundSpeedMetersPerSecond = 343

function requireRange(value: number, minimum: number, maximum: number, unit: string) {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new RangeError(`Expected ${minimum} to ${maximum} ${unit}`)
  }
}

export function soundWaveUnits(frequencyHz: number, speedMetersPerSecond = airSoundSpeedMetersPerSecond) {
  requireRange(frequencyHz, 1, 100000, 'Hz')
  requireRange(speedMetersPerSecond, 1, 20000, 'm/s')
  return { periodSeconds: 1 / frequencyHz, wavelengthMeters: speedMetersPerSecond / frequencyHz }
}

export function soundPressureLevelDb(rmsPressurePa: number) {
  requireRange(rmsPressurePa, 0, Number.MAX_VALUE, 'Pa RMS')
  return 20 * (Math.log10(rmsPressurePa) - Math.log10(airReferencePressurePa))
}

export interface PressureTone {
  frequencyHz: number
  peakPressurePa: number
  phaseDegrees: number
}

export function pressureOscillator({ frequencyHz, peakPressurePa, phaseDegrees }: PressureTone) {
  soundWaveUnits(frequencyHz)
  requireRange(peakPressurePa, 0, 2, 'Pa peak')
  requireRange(phaseDegrees, 0, 360, 'degrees')
  const angularFrequency = 2 * Math.PI * frequencyHz
  const phaseRadians = (phaseDegrees % 360) * radiansPerDegree
  return (timeSeconds: number) => peakPressurePa * Math.sin(angularFrequency * timeSeconds + phaseRadians)
}

export const waveformMarkers = ['Period', 'Positive peaks', 'Zero crossings'] as const
export type WaveformMarker = typeof waveformMarkers[number]

/** Find the first matching phase at or after the time origin. */
export function pressureMarkers(tone: PressureTone, marker: WaveformMarker) {
  const { periodSeconds } = soundWaveUnits(tone.frequencyHz)
  requireRange(tone.peakPressurePa, 0, 2, 'Pa peak')
  requireRange(tone.phaseDegrees, 0, 360, 'degrees')
  const spacingDegrees = marker === 'Zero crossings' ? 180 : 360
  const targetDegrees = marker === 'Positive peaks' ? 90 : 0
  const phaseOffset = (targetDegrees - tone.phaseDegrees) % spacingDegrees
  const firstSeconds = ((phaseOffset + spacingDegrees) % spacingDegrees) / 360 * periodSeconds
  const spacingSeconds = spacingDegrees / 360 * periodSeconds
  return {
    firstSeconds, secondSeconds: firstSeconds + spacingSeconds, spacingSeconds,
    pressurePa: marker === 'Positive peaks' ? tone.peakPressurePa : 0,
  }
}

export function combinePressureTones(toneA: PressureTone, toneB: PressureTone) {
  const pressureAAt = pressureOscillator(toneA)
  const pressureBAt = pressureOscillator(toneB)
  const sameFrequency = toneA.frequencyHz === toneB.frequencyHz
  const phaseDifference = (toneB.phaseDegrees - toneA.phaseDegrees) * radiansPerDegree
  const { peakPressurePa: a } = toneA
  const { peakPressurePa: b } = toneB
  // Equivalent to adding two phasors. This form avoids subtracting large powers near cancellation.
  const peakPa = sameFrequency ? Math.hypot(a - b, 2 * Math.sqrt(a * b) * Math.cos(phaseDifference / 2)) : undefined
  // Over whole cycles of both tones, distinct frequencies have a zero mean product.
  const wholeCycleRmsPa = (peakPa ?? Math.hypot(a, b)) / Math.SQRT2
  return {
    pressureAAt, pressureBAt, pressureAt: (seconds: number) => pressureAAt(seconds) + pressureBAt(seconds),
    peakPa, wholeCycleRmsPa,
  }
}

export const harmonicShapes = ['Square', 'Triangle', 'Sawtooth'] as const
export type HarmonicShape = typeof harmonicShapes[number]
export const maximumHarmonic = 21

export interface HarmonicComponent {
  harmonic: number
  frequencyHz: number
  sineCoefficientPa: number
}

export function harmonicComponents(shape: HarmonicShape, fundamentalHz: number, highestHarmonic: number): HarmonicComponent[] {
  requireRange(fundamentalHz, 1, 100000 / maximumHarmonic, 'Hz fundamental')
  if (!harmonicShapes.includes(shape)) throw new RangeError('Unknown harmonic shape')
  if (!Number.isInteger(highestHarmonic) || highestHarmonic < 1 || highestHarmonic > maximumHarmonic) {
    throw new RangeError(`Highest harmonic must be an integer from 1 to ${maximumHarmonic}`)
  }
  return Array.from({ length: highestHarmonic }, (_, index) => {
    const harmonic = index + 1
    const odd = harmonic % 2 === 1
    let sineCoefficientPa = 0
    if (shape === 'Sawtooth') sineCoefficientPa = (odd ? 2 : -2) / (Math.PI * harmonic)
    if (shape === 'Square' && odd) sineCoefficientPa = 4 / (Math.PI * harmonic)
    if (shape === 'Triangle' && odd) {
      sineCoefficientPa = (harmonic % 4 === 1 ? 8 : -8) / (Math.PI * harmonic) ** 2
    }
    return { harmonic, frequencyHz: fundamentalHz * harmonic, sineCoefficientPa }
  })
}

export function harmonicPressureAt(components: readonly HarmonicComponent[], timeSeconds: number) {
  let pressurePa = 0
  for (const { frequencyHz, sineCoefficientPa } of components) {
    pressurePa += sineCoefficientPa * Math.sin(2 * Math.PI * frequencyHz * timeSeconds)
  }
  return pressurePa
}

export const previewDurationSeconds = 2
export const previewGainPerPascal = 0.015

/** Fixed pressure-to-PCM scale shared by the three labs. The short fades soften starts and ends. */
export function soundPreviewSamples(sampleRateHz: number, pressureAt: (seconds: number) => number) {
  requireRange(sampleRateHz, 8000, 384000, 'samples/s')
  if (!Number.isInteger(sampleRateHz)) throw new RangeError('Preview sample rate must be an integer')
  const samples = new Float32Array(previewDurationSeconds * sampleRateHz)
  const fadeSamples = 0.02 * sampleRateHz
  for (let index = 0; index < samples.length; index++) {
    const envelope = Math.min(1, index / fadeSamples, (samples.length - 1 - index) / fadeSamples)
    samples[index] = pressureAt(index / sampleRateHz) * previewGainPerPascal * envelope
  }
  return samples
}
