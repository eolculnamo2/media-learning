export interface ConvolutionTerm {
  tapIndex: number
  inputIndex: number
  inBounds: boolean
  input: number
  tap: number
  product: number
}

const maxSignalLength = 65_536
const maxTapCount = 256

function checkedValues(values: ArrayLike<number>, maxSize: number, name: string) {
  if (!Number.isInteger(values.length) || values.length < 1 || values.length > maxSize) {
    throw new RangeError(`${name} must contain 1 to ${maxSize} values`)
  }
  const samples = Array.from(values)
  if (!samples.every(Number.isFinite)) throw new RangeError(`${name} must be finite`)
  return samples
}

function convolutionProducts(input: number[], taps: number[], index: number) {
  return taps.map((tap, tapIndex): ConvolutionTerm => {
    const inputIndex = index - tapIndex
    const inBounds = inputIndex >= 0 && inputIndex < input.length
    const sample = inBounds ? input[inputIndex] : 0
    return { tapIndex, inputIndex, inBounds, input: sample, tap, product: sample * tap }
  })
}

function sumProducts(terms: readonly ConvolutionTerm[]) {
  return terms.reduce((sum, term) => sum + term.product, 0)
}

/** One output sample of full linear convolution with zero-extension at both edges. */
export function inspectConvolution(input: ArrayLike<number>, impulse: ArrayLike<number>, index: number) {
  const samples = checkedValues(input, maxSignalLength, 'Signal')
  const taps = checkedValues(impulse, maxTapCount, 'Impulse response')
  if (!Number.isInteger(index) || index < 0 || index >= samples.length + taps.length - 1) {
    throw new RangeError('Output index is outside the convolution')
  }
  const terms = convolutionProducts(samples, taps, index)
  return { index, terms, output: sumProducts(terms) }
}

export function linearConvolve(input: ArrayLike<number>, impulse: ArrayLike<number>) {
  const samples = checkedValues(input, maxSignalLength, 'Signal')
  const taps = checkedValues(impulse, maxTapCount, 'Impulse response')
  return Array.from({ length: samples.length + taps.length - 1 }, (_, index) =>
    sumProducts(convolutionProducts(samples, taps, index)))
}

export type IirMode = 'low-pass' | 'high-pass' | 'band-pass' | 'peaking-eq'
export interface DigitalFilter {
  /** Feedforward coefficients, in order of increasing delay. */
  readonly feedforward: readonly number[]
  /** Denominator coefficients, with a fixed leading coefficient of 1. */
  readonly denominator: readonly [1, ...number[]]
}

export function movingAverage(tapCount: number): DigitalFilter {
  if (!Number.isInteger(tapCount) || tapCount < 1 || tapCount > maxTapCount) {
    throw new RangeError(`Moving average needs 1 to ${maxTapCount} taps`)
  }
  return { feedforward: Array<number>(tapCount).fill(1 / tapCount), denominator: [1] }
}

export function designBiquad(mode: IirMode, sampleRateHz: number, frequencyHz: number, q: number, gainDb = 0): DigitalFilter {
  if (!Number.isFinite(sampleRateHz) || sampleRateHz <= 0 || !Number.isFinite(frequencyHz)
    || frequencyHz <= 0 || frequencyHz >= sampleRateHz / 2) {
    throw new RangeError('Filter frequency must lie strictly between DC and Nyquist')
  }
  if (!Number.isFinite(q) || q < 0.05 || q > 50 || !Number.isFinite(gainDb) || Math.abs(gainDb) > 60) {
    throw new RangeError('Biquad requires Q between 0.05 and 50 and gain between −60 and +60 dB')
  }
  const radians = 2 * Math.PI * (frequencyHz / sampleRateHz)
  const cosine = Math.cos(radians)
  const alpha = Math.sin(radians) / (2 * q)
  const a1 = -2 * cosine
  let a0 = 1 + alpha
  let a2 = 1 - alpha
  let numerator: [number, number, number]
  switch (mode) {
    case 'low-pass': {
      const half = Math.sin(radians / 2) ** 2
      numerator = [half, 2 * half, half]
      break
    }
    case 'high-pass': {
      const half = Math.cos(radians / 2) ** 2
      numerator = [half, -2 * half, half]
      break
    }
    case 'band-pass':
      numerator = [alpha, 0, -alpha]
      break
    case 'peaking-eq': {
      const amplitude = 10 ** (gainDb / 40)
      numerator = [1 + alpha * amplitude, a1, 1 - alpha * amplitude]
      a0 = 1 + alpha / amplitude
      a2 = 1 - alpha / amplitude
      break
    }
    default:
      throw new RangeError('Unknown biquad mode')
  }
  return { feedforward: numerator.map((coefficient) => coefficient / a0), denominator: [1, a1 / a0, a2 / a0] }
}

/** Apply a normalized causal filter from rest and return one output for each input. */
export function filterSignal(input: ArrayLike<number>, filter: DigitalFilter) {
  const samples = checkedValues(input, maxSignalLength, 'Signal')
  const feedforward = checkedValues(filter.feedforward, maxTapCount, 'Feedforward coefficients')
  const denominator = checkedValues(filter.denominator, maxTapCount, 'Denominator coefficients')
  if (denominator[0] !== 1) throw new RangeError('Denominator must begin with 1')
  const output: number[] = []
  samples.forEach((_, index) => {
    let value = 0
    for (let lag = 0; lag < feedforward.length && lag <= index; lag++) {
      value += feedforward[lag] * samples[index - lag]
    }
    for (let lag = 1; lag < denominator.length && lag <= index; lag++) {
      value -= denominator[lag] * output[index - lag]
    }
    output.push(value)
  })
  return output
}

function coefficientResponse(coefficients: readonly number[], radians: number) {
  let real = 0
  let imaginary = 0
  let derivativeReal = 0
  let derivativeImaginary = 0
  coefficients.forEach((coefficient, delay) => {
    const cosine = coefficient * Math.cos(radians * delay)
    const sine = coefficient * Math.sin(radians * delay)
    real += cosine
    imaginary -= sine
    derivativeReal -= delay * sine
    derivativeImaginary -= delay * cosine
  })
  const magnitude = Math.hypot(real, imaginary)
  return {
    magnitude,
    phase: Math.atan2(imaginary, real),
    phaseSlope: (derivativeImaginary * real - derivativeReal * imaginary) / magnitude ** 2,
  }
}

/** Steady-state response. Group delay is −dφ/dω, with ω in rad/sample. */
export function filterResponse(filter: DigitalFilter, sampleRateHz: number, frequencyHz: number) {
  if (!Number.isFinite(sampleRateHz) || sampleRateHz <= 0 || !Number.isFinite(frequencyHz)
    || frequencyHz < 0 || frequencyHz > sampleRateHz / 2) {
    throw new RangeError('Response frequency must be between DC and Nyquist')
  }
  const radians = 2 * Math.PI * (frequencyHz / sampleRateHz)
  const numerator = coefficientResponse(filter.feedforward, radians)
  const denominator = coefficientResponse(filter.denominator, radians)
  const magnitude = numerator.magnitude / denominator.magnitude
  const angle = numerator.phase - denominator.phase
  // A near-null has insufficient magnitude for a useful phase readout.
  const hasPhase = Number.isFinite(magnitude) && magnitude > 1e-10
  return {
    magnitude,
    gainDb: 20 * Math.log10(magnitude),
    phaseRadians: hasPhase ? Math.atan2(Math.sin(angle), Math.cos(angle)) : null,
    groupDelaySamples: hasPhase ? denominator.phaseSlope - numerator.phaseSlope : null,
  }
}

export interface CompressorSettings {
  thresholdDb: number
  ratio: number
  kneeDb: number
  attackMs: number
  releaseMs: number
  makeupDb: number
}

function validateCompressor(settings: CompressorSettings) {
  const { thresholdDb, ratio, kneeDb, attackMs, releaseMs, makeupDb } = settings
  if (![thresholdDb, ratio, kneeDb, attackMs, releaseMs, makeupDb].every(Number.isFinite)
    || thresholdDb < -120 || thresholdDb > 0 || ratio < 1 || ratio > 1000
    || kneeDb < 0 || kneeDb > 60 || attackMs < 0 || releaseMs < 0 || Math.abs(makeupDb) > 60) {
    throw new RangeError('Compressor settings are outside the model bounds')
  }
}

function compressionGainDb(inputDb: number, settings: CompressorSettings) {
  const { thresholdDb, ratio, kneeDb } = settings
  const above = inputDb - thresholdDb
  const slopeChange = 1 / ratio - 1
  if (above <= -kneeDb / 2) return 0
  if (above >= kneeDb / 2) return slopeChange * above
  return slopeChange * (above + kneeDb / 2) ** 2 / (2 * kneeDb)
}

/** Steady output in dBFS for the given dBFS input, including makeup gain. */
export function compressorTransferDb(inputDb: number, settings: CompressorSettings) {
  validateCompressor(settings)
  if (!Number.isFinite(inputDb) && inputDb !== -Infinity) throw new RangeError('Invalid input level')
  return inputDb + compressionGainDb(inputDb, settings) + settings.makeupDb
}

/** Feed-forward peak level model. The time constants reach 1 − 1/e of a gain step in dB. */
export function compressorEnvelope(inputLevelsDb: ArrayLike<number>, sampleRateHz: number, settings: CompressorSettings) {
  validateCompressor(settings)
  if (!Number.isFinite(sampleRateHz) || sampleRateHz <= 0
    || !Number.isInteger(inputLevelsDb.length) || inputLevelsDb.length < 1 || inputLevelsDb.length > maxSignalLength) {
    throw new RangeError('Envelope requires a positive sample rate and a bounded input record')
  }
  const stepMs = 1000 / sampleRateHz
  const attackWeight = settings.attackMs === 0 ? 1 : -Math.expm1(-stepMs / settings.attackMs)
  const releaseWeight = settings.releaseMs === 0 ? 1 : -Math.expm1(-stepMs / settings.releaseMs)
  let gainDb = 0
  return Array.from(inputLevelsDb, (inputDb) => {
    if (!Number.isFinite(inputDb) && inputDb !== -Infinity) throw new RangeError('Invalid input level')
    const targetGainDb = compressionGainDb(inputDb, settings)
    const weight = targetGainDb < gainDb ? attackWeight : releaseWeight
    gainDb += weight * (targetGainDb - gainDb)
    return { inputDb, targetGainDb, gainDb, outputDb: inputDb + gainDb + settings.makeupDb }
  })
}
