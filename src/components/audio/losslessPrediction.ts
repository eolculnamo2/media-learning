const maxBlockSamples = 64
const maxRiceParameter = 35
const maxPayloadBits = maxBlockSamples * (maxRiceParameter + 2)
const minPcm = -(2 ** 31)
const maxPcm = 2 ** 31 - 1

export const losslessLabRateHz = 48_000
export const losslessLabBitDepth = 16
export const losslessLabSamples = maxBlockSamples
export const losslessBlockSizes = [8, 16, 32, 64] as const

export const losslessPresets = {
  ramp: 'Smooth ramp',
  tone: 'Periodic tone',
  noise: 'Wideband noise',
} as const

export type LosslessPreset = keyof typeof losslessPresets

export const losslessPredictors = {
  'fixed-0': { label: 'Fixed order 0 · zero', coefficients: [], shift: 0, coefficientBits: 0 },
  'fixed-1': { label: 'Fixed order 1 · previous sample', coefficients: [1], shift: 0, coefficientBits: 0 },
  'fixed-2': { label: 'Fixed order 2 · extrapolate slope', coefficients: [2, -1], shift: 0, coefficientBits: 0 },
  'fixed-3': { label: 'Fixed order 3', coefficients: [3, -3, 1], shift: 0, coefficientBits: 0 },
  'fixed-4': { label: 'Fixed order 4', coefficients: [4, -6, 4, -1], shift: 0, coefficientBits: 0 },
  linear: { label: 'Linear · two tone-tuned taps', coefficients: [7, -4], shift: 2, coefficientBits: 8 },
} as const

export type LosslessPredictor = keyof typeof losslessPredictors

interface PredictionBlock {
  predictor: LosslessPredictor
  sampleCount: number
  warmup: readonly number[]
  riceParameter: number
  residualBits: string
}

export function losslessPresetSamples(preset: LosslessPreset) {
  let state = 0xc0ffee
  return Array.from({ length: losslessLabSamples }, (_, sample) => {
    switch (preset) {
      case 'ramp': return -8_000 + 224 * sample
      case 'tone': return Math.round(12_000 * Math.sin(Math.acos(7 / 8) * sample))
      case 'noise':
        state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0
        return (state >>> 16) - 32_768
      default: throw new RangeError('Unknown PCM preset')
    }
  })
}

function predictorSettings(predictor: LosslessPredictor) {
  if (!Object.hasOwn(losslessPredictors, predictor)) throw new RangeError('Unknown predictor')
  return losslessPredictors[predictor]
}

function isPcm(sample: number) {
  return Number.isInteger(sample) && sample >= minPcm && sample <= maxPcm
}

function predict(samples: ArrayLike<number>, index: number, coefficients: readonly number[], shift: number) {
  const sum = coefficients.reduce((value, coefficient, tap) => value + coefficient * samples[index - 1 - tap], 0)
  // Division followed by floor gives an arithmetic right shift without narrowing to 32 bits.
  return Math.floor(sum / 2 ** shift)
}

function foldResidual(residual: number) {
  return residual < 0 ? -2 * residual - 1 : 2 * residual
}

function bestRiceParameter(folded: readonly number[]) {
  let best = { parameter: 0, bits: Infinity }
  for (let parameter = 0; parameter <= maxRiceParameter; parameter++) {
    const divisor = 2 ** parameter
    const bits = folded.reduce((total, value) => total + Math.floor(value / divisor) + 1 + parameter, 0)
    if (bits < best.bits) best = { parameter, bits }
  }
  return best.parameter
}

/** Encode one mono teaching block. The wider residual and parameter ranges keep 32-bit PCM extremes reversible. */
export function encodePredictionBlock(input: ArrayLike<number>, predictor: LosslessPredictor) {
  const { coefficients, shift } = predictorSettings(predictor)
  if (!Number.isInteger(input.length) || input.length < Math.max(1, coefficients.length) || input.length > maxBlockSamples) {
    throw new RangeError('Sample count must fit the predictor order and the teaching block limit')
  }
  const samples = Array.from(input)
  if (!samples.every(isPcm)) throw new RangeError('Expected signed 32-bit PCM integers')

  const warmup = samples.slice(0, coefficients.length)
  const predictions = samples.slice(warmup.length).map((_, index) => predict(samples, index + warmup.length, coefficients, shift))
  const residuals = predictions.map((value, index) => samples[index + warmup.length] - value)
  const folded = residuals.map(foldResidual)
  const riceParameter = bestRiceParameter(folded)
  const divisor = 2 ** riceParameter
  const words = folded.map((value) => {
    const quotient = Math.floor(value / divisor)
    const remainder = riceParameter === 0 ? '' : (value % divisor).toString(2).padStart(riceParameter, '0')
    return '0'.repeat(quotient) + '1' + remainder
  })
  const block = { predictor, sampleCount: samples.length, warmup, riceParameter, residualBits: words.join('') }
  return { block, samples, predictions, residuals, words }
}

/** Decode from the teaching parameters, warm-up PCM and Rice payload alone. */
export function decodePredictionBlock({ predictor, sampleCount, warmup, riceParameter, residualBits }: PredictionBlock) {
  const { coefficients, shift } = predictorSettings(predictor)
  if (!Number.isInteger(sampleCount) || sampleCount < Math.max(1, coefficients.length) || sampleCount > maxBlockSamples
    || warmup.length !== coefficients.length || !Array.from(warmup).every(isPcm)) {
    throw new RangeError('Invalid teaching block sample count or warm-up')
  }
  if (!Number.isInteger(riceParameter) || riceParameter < 0 || riceParameter > maxRiceParameter
    || residualBits.length > maxPayloadBits || /[^01]/.test(residualBits)) {
    throw new RangeError('Invalid bounded Rice payload')
  }

  const samples = Array.from(warmup)
  let cursor = 0
  while (samples.length < sampleCount) {
    const start = cursor
    while (residualBits[cursor] === '0') cursor++
    const end = cursor + 1 + riceParameter
    if (end > residualBits.length) throw new RangeError('Truncated Rice word')

    const quotient = cursor - start
    const remainder = riceParameter === 0 ? 0 : Number.parseInt(residualBits.slice(cursor + 1, end), 2)
    const folded = quotient * 2 ** riceParameter + remainder
    const residual = folded % 2 === 0 ? folded / 2 : -(folded + 1) / 2
    const sample = predict(samples, samples.length, coefficients, shift) + residual
    if (!isPcm(sample)) throw new RangeError('Reconstruction exceeds signed 32-bit PCM')
    samples.push(sample)
    cursor = end
  }
  if (cursor !== residualBits.length) throw new RangeError('Trailing Rice payload')
  return samples
}

/** Bin equal populations by magnitude. The original comparison excludes the same warm-up indexes. */
export function losslessMagnitudeDistribution(samples: readonly number[], residuals: readonly number[]) {
  const binIndex = (sample: number) => sample === 0 ? 0 : Math.floor(Math.log2(Math.abs(sample))) + 1
  const originalBins = samples.map(binIndex)
  const residualBins = residuals.map(binIndex)
  const bins = Array.from({ length: Math.max(0, ...originalBins, ...residualBins) + 1 }, (_, index) => ({
    minimum: index === 0 ? 0 : 2 ** (index - 1),
    maximum: 2 ** index - 1,
    original: 0,
    residual: 0,
  }))
  originalBins.forEach((index) => bins[index].original++)
  residualBins.forEach((index) => bins[index].residual++)
  return bins
}
