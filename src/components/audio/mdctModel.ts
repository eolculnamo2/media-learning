const maxAdvance = 256
const maxMdctSamples = 4096

interface MdctBlock {
  start: number
  coefficients: Float64Array
  codedCoefficients: Float64Array
  inverse: Float64Array
  synthesis: Float64Array
}

function sineWindow(advance: number) {
  return Float64Array.from({ length: 2 * advance }, (_, n) => Math.sin(Math.PI * (n + 0.5) / (2 * advance)))
}

function mdctBasis(advance: number) {
  return Array.from({ length: advance }, (_, k) => (
    Float64Array.from({ length: 2 * advance }, (_, n) => (
      Math.cos(Math.PI / advance * (n + 0.5 + advance / 2) * (k + 0.5))
    ))
  ))
}

function inverseBlock(coefficients: Float64Array, basis: Float64Array[], weights: Float64Array) {
  const inverse = new Float64Array(weights.length)
  coefficients.forEach((value, k) => {
    const scaled = value * 2 / coefficients.length
    basis[k].forEach((weight, n) => { inverse[n] += weight * scaled })
  })
  return { inverse, synthesis: inverse.map((value, n) => value * weights[n]) }
}

/** Invert a block of unscaled coefficients and apply the shared sine synthesis window. */
export function synthesizeMdctBlock(coefficients: Float64Array) {
  const advance = coefficients.length
  if (advance < 2 || advance > maxAdvance || advance % 2 !== 0 || !coefficients.every(Number.isFinite)) {
    throw new RangeError('MDCT synthesis requires an even block of 2 to 256 finite coefficients')
  }
  return inverseBlock(coefficients, mdctBasis(advance), sineWindow(advance))
}

/** Analysis sums are unscaled; the inverse applies 2/N to N real coefficients. */
export function lappedMdct(samples: ArrayLike<number>, advance: number, quantizationStep = 0) {
  if (!Number.isInteger(advance) || advance < 2 || advance > maxAdvance || advance % 2 !== 0
    || !Number.isInteger(samples.length) || samples.length < 1 || samples.length > maxMdctSamples
    || !Number.isFinite(quantizationStep) || (quantizationStep !== 0 && (quantizationStep < 1e-12 || quantizationStep > 1))) {
    throw new RangeError('MDCT requires bounded samples, an even advance of 2 to 256, and a quantization step of 0 or 1e-12 to 1')
  }
  const input = Float64Array.from(samples)
  if (!input.every(Number.isFinite)) throw new RangeError('MDCT samples must be finite')
  const weights = sineWindow(advance)
  const basis = mdctBasis(advance)
  const reconstructed = new Float64Array(input.length)
  const blocks: MdctBlock[] = []

  // Begin one hop before sample zero and zero-extend through the last window.
  // Each retained sample appears in two adjacent blocks.
  for (let start = -advance; start < input.length; start += advance) {
    const windowed = weights.map((weight, n) => weight * (input[start + n] ?? 0))
    const coefficients = Float64Array.from(basis, (row) => (
      row.reduce((sum, value, n) => sum + value * windowed[n], 0)
    ))
    const codedCoefficients = quantizationStep === 0 ? coefficients : coefficients.map((value) => {
      const rounded = Math.round(Math.abs(value) / quantizationStep) * quantizationStep
      return rounded === 0 ? 0 : Math.sign(value) * rounded
    })
    const { inverse, synthesis } = inverseBlock(codedCoefficients, basis, weights)
    synthesis.forEach((value, n) => {
      const index = start + n
      if (index >= 0 && index < input.length) reconstructed[index] += value
    })
    blocks.push({ start, coefficients, codedCoefficients, inverse, synthesis })
  }
  const maxAbsoluteError = reconstructed.reduce((maximum, value, index) => (
    Math.max(maximum, Math.abs(value - input[index]))
  ), 0)
  return { weights, blocks, reconstructed, maxAbsoluteError }
}
