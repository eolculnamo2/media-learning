import { lappedMdct, synthesizeMdctBlock } from './mdctModel.ts'

export const compressionRateHz = 8_000
export const compressionAdvance = 16
const coefficientsPerBand = 4
const bandCount = compressionAdvance / coefficientsPerBand
const headerWidth = 3
const maxLevel = 6
const riceParameter = 2
export const compressionHeaderBits = bandCount * headerWidth
export const compressionMaxBits = 192

export const compressionPresets = {
  'close-tones': 'Strong tone and weaker neighbors',
  'split-tones': 'Tones in widely separated bands',
  transient: 'Quiet tone and a sharp attack',
} as const

export type CompressionPreset = keyof typeof compressionPresets
export type CompressionAllocation = 'masking' | 'energy'

function presetSamples(preset: CompressionPreset) {
  return Float64Array.from({ length: 64 }, (_, n) => {
    const tone = (hz: number) => Math.sin(2 * Math.PI * hz * n / compressionRateHz)
    switch (preset) {
      case 'close-tones': return 0.62 * tone(625) + 0.13 * tone(1375) + 0.07 * tone(2875)
      case 'split-tones': return 0.57 * tone(625) + 0.2 * tone(3375)
      case 'transient': return 0.07 * tone(625) + (n === 37 ? 0.8 : n === 38 ? -0.26 : 0)
      default: throw new RangeError('Unknown compression preset')
    }
  })
}

function quantizerStep(level: number) {
  return level === 0 ? 0 : 2 ** (2 - level)
}

function riceCode(index: number) {
  const folded = index < 0 ? -2 * index - 1 : 2 * index
  const divisor = 2 ** riceParameter
  return '0'.repeat(Math.floor(folded / divisor)) + '1'
    + (folded % divisor).toString(2).padStart(riceParameter, '0')
}

/** Decode the teaching block, a 12-bit level header followed by Rice words in bin order. */
export function decodeCompressionBlock(bits: string) {
  if (bits.length < compressionHeaderBits || bits.length > compressionMaxBits || /[^01]/.test(bits)) {
    throw new RangeError('Expected a bounded binary compression block')
  }
  const levels = Array.from({ length: bandCount }, (_, band) => Number.parseInt(
    bits.slice(band * headerWidth, (band + 1) * headerWidth), 2,
  ))
  if (levels.some((level) => level > maxLevel)) throw new RangeError('Unsupported quantizer level')

  let cursor = compressionHeaderBits
  const indices = new Int16Array(compressionAdvance)
  const coefficients = new Float64Array(compressionAdvance)
  const words = new Array<string>(compressionAdvance).fill('')
  levels.forEach((level, band) => {
    if (level === 0) return
    const step = quantizerStep(level)
    for (let n = 0; n < coefficientsPerBand; n++) {
      const start = cursor
      while (bits[cursor] === '0') cursor++
      if (cursor + 1 + riceParameter > bits.length) throw new RangeError('Truncated Rice word')
      const quotient = cursor - start
      const remainder = Number.parseInt(bits.slice(cursor + 1, cursor + 1 + riceParameter), 2)
      cursor += 1 + riceParameter
      const folded = quotient * 2 ** riceParameter + remainder
      const index = folded % 2 === 0 ? folded / 2 : -(folded + 1) / 2
      const bin = band * coefficientsPerBand + n
      words[bin] = bits.slice(start, cursor)
      indices[bin] = index
      coefficients[bin] = index * step
    }
  })
  if (cursor !== bits.length) throw new RangeError('Trailing compression bits')
  return { levels, words, indices, coefficients }
}

function quantizeBand(coefficients: Float64Array, level: number) {
  const step = quantizerStep(level)
  const indices = Array.from(coefficients, (value) => level === 0 ? 0 : Math.sign(value) * Math.round(Math.abs(value) / step))
  const codes = level === 0 ? [] : indices.map(riceCode)
  const payload = codes.join('')
  const error = coefficients.reduce((sum, value, bin) => sum + (value - indices[bin] * step) ** 2, 0)
  return { level, step, payload, error }
}

type QuantizedBand = ReturnType<typeof quantizeBand>
interface Allocation {
  cost: number
  bands: QuantizedBand[]
}

function allocateBands(candidates: QuantizedBand[][], weights: number[], budget: number) {
  let previous = new Map<number, Allocation>([[0, { cost: 0, bands: [] }]])
  candidates.forEach((options, band) => {
    const next = new Map<number, Allocation>()
    for (const [used, selection] of previous) {
      for (const option of options) {
        const bits = used + option.payload.length
        if (bits > budget) continue
        const cost = selection.cost + option.error * weights[band]
        const existing = next.get(bits)
        if (!existing || cost < existing.cost) next.set(bits, { cost, bands: [...selection.bands, option] })
      }
    }
    previous = next
  })
  // Resolve an equal-cost choice to the smaller payload. Remaining ties retain traversal order.
  const chosen = [...previous].sort(([aBits, a], [bBits, b]) => a.cost - b.cost || aBits - bBits)[0][1]
  return chosen.bands
}

function encodeBlock(coefficients: Float64Array, budget: number, allocation: CompressionAllocation) {
  const bands = Array.from({ length: bandCount }, (_, band) => (
    coefficients.slice(band * coefficientsPerBand, (band + 1) * coefficientsPerBand)
  ))
  const energies = bands.map((values) => values.reduce((total, value) => total + value ** 2, 0))
  // Synthetic simultaneous masking in unscaled coefficient-squared units.
  // A source band spreads farther upward than downward. There is no SPL calibration.
  const thresholds = energies.map((_, band) => energies.reduce((total, energy, source) => {
    const distance = band - source
    return total + 0.12 * energy * (distance >= 0 ? 0.40 ** distance : 0.10 ** -distance)
  }, 0.02))
  const weights = thresholds.map((threshold) => allocation === 'masking' ? 1 / threshold : 1)
  const candidates = bands.map((values) => Array.from({ length: maxLevel + 1 }, (_, level) => quantizeBand(values, level)))
  const chosen = allocateBands(candidates, weights, budget - compressionHeaderBits)
  const header = chosen.map(({ level }) => level.toString(2).padStart(headerWidth, '0')).join('')
  const payload = chosen.map((option) => option.payload).join('')
  return {
    bits: header + payload,
    header,
    payload,
    bands: chosen.map(({ level, step, payload: bandPayload, error }, band) => ({
      level, step, payloadBits: bandPayload.length, error,
      startBin: band * coefficientsPerBand,
      endBin: (band + 1) * coefficientsPerBand - 1,
      lowHz: band * coefficientsPerBand * compressionRateHz / (2 * compressionAdvance),
      highHz: (band + 1) * coefficientsPerBand * compressionRateHz / (2 * compressionAdvance),
      energy: energies[band],
      threshold: thresholds[band],
    })),
  }
}

export function modelAudioCompression(preset: CompressionPreset, budget: number, allocation: CompressionAllocation) {
  if (!Number.isInteger(budget) || budget < compressionHeaderBits || budget > compressionMaxBits
    || (allocation !== 'masking' && allocation !== 'energy')) {
    throw new RangeError('Expected a bounded whole-bit budget and a known allocation objective')
  }
  const input = presetSamples(preset)
  const analysis = lappedMdct(input, compressionAdvance)
  const reconstructed = new Float64Array(input.length)
  const blocks = analysis.blocks.map(({ start, coefficients }) => {
    const samples = analysis.weights.map((_, n) => input[start + n] ?? 0)
    const windowed = samples.map((sample, n) => sample * analysis.weights[n])
    const encoded = encodeBlock(coefficients, budget, allocation)
    const decoded = decodeCompressionBlock(encoded.bits)
    const { inverse, synthesis } = synthesizeMdctBlock(decoded.coefficients)
    synthesis.forEach((sample, n) => {
      const index = start + n
      if (index >= 0 && index < reconstructed.length) reconstructed[index] += sample
    })
    return { start, samples, windowed, coefficients, encoded, decoded, inverse, synthesis }
  })
  const error = reconstructed.map((sample, n) => sample - input[n])
  const rmsError = Math.sqrt(error.reduce((sum, sample) => sum + sample ** 2, 0) / error.length)
  return { input, weights: analysis.weights, blocks, reconstructed, error, rmsError }
}
