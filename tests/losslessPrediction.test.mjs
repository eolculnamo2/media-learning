import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodePredictionBlock, encodePredictionBlock, losslessMagnitudeDistribution, losslessPresetSamples,
} from '../src/components/audio/losslessPrediction.ts'

test('decoder recovers an independently written signed Rice packet from warm-up and bits', () => {
  const block = {
    predictor: 'fixed-1',
    sampleCount: 6,
    warmup: [100],
    riceParameter: 2,
    // Residuals 0, +1, -1, -3, +5 use folded values 0, 2, 1, 5, 10.
    residualBits: '100' + '110' + '101' + '0101' + '00110',
  }
  assert.deepEqual(decodePredictionBlock(block), [100, 100, 101, 100, 97, 102])
})

test('encoder writes independently known residuals and Rice words, including k = 0', () => {
  const { block, predictions, residuals, words } = encodePredictionBlock([1000, 1006, 1011, 1017], 'fixed-2')
  assert.deepEqual(predictions, [1012, 1016])
  assert.deepEqual(residuals, [-1, 1])
  assert.deepEqual(words, ['01', '001'])
  assert.deepEqual(block, {
    predictor: 'fixed-2', sampleCount: 4, warmup: [1000, 1006], riceParameter: 0, residualBits: '01001',
  })
})

test('fixed orders and signed linear rounding match a BigInt oracle at PCM extremes', () => {
  const minimum = -0x8000_0000
  const maximum = 0x7fff_ffff
  const samples = Int32Array.of(minimum, maximum, minimum, maximum, minimum, maximum, minimum, maximum)
  const input = Array.from(samples, BigInt)
  const cases = [
    ['fixed-0', 0, () => 0n],
    ['fixed-1', 1, (n) => input[n - 1]],
    ['fixed-2', 2, (n) => 2n * input[n - 1] - input[n - 2]],
    ['fixed-3', 3, (n) => 3n * (input[n - 1] - input[n - 2]) + input[n - 3]],
    ['fixed-4', 4, (n) => 4n * (input[n - 1] + input[n - 3]) - 6n * input[n - 2] - input[n - 4]],
    ['linear', 2, (n) => (7n * input[n - 1] - 4n * input[n - 2]) >> 2n],
  ]
  for (const [predictor, order, expected] of cases) {
    const encoded = encodePredictionBlock(samples, predictor)
    const residuals = input.slice(order).map((sample, index) => Number(sample - expected(index + order)))
    assert.deepEqual(encoded.residuals, residuals, predictor)
    assert.deepEqual(encoded.block.warmup, Array.from(samples.slice(0, order)), predictor)
    assert.deepEqual(decodePredictionBlock(encoded.block), Array.from(samples), predictor)
  }

  const negative = encodePredictionBlock([2, -1, 7], 'linear')
  assert.deepEqual(negative.predictions, [-4]) // Floor of (-7 - 8) / 4.
  assert.equal(negative.residuals[0], 11)
})

test('independent block starts carry warm-up even when history continues', () => {
  const first = encodePredictionBlock([-8, -5, -2, 1], 'fixed-2')
  const second = encodePredictionBlock([4, 7, 10, 13], 'fixed-2')
  assert.deepEqual(first.block.warmup, [-8, -5])
  assert.deepEqual(second.block.warmup, [4, 7])
  assert.equal(second.block.residualBits, '11')
  assert.deepEqual(decodePredictionBlock(second.block), [4, 7, 10, 13])

  const warmupOnly = encodePredictionBlock([4, 7], 'fixed-2')
  assert.equal(warmupOnly.block.residualBits, '')
  assert.deepEqual(decodePredictionBlock(warmupOnly.block), [4, 7])
})

test('ramp prediction is sparse while wideband noise can cost more than raw PCM', () => {
  const ramp = encodePredictionBlock(losslessPresetSamples('ramp').slice(0, 16), 'fixed-2')
  const noise = encodePredictionBlock(losslessPresetSamples('noise').slice(0, 16), 'fixed-2')
  assert.equal(ramp.block.residualBits, '1'.repeat(14))
  assert.ok(noise.block.residualBits.length + 32 > 16 * 16)
  const tone = losslessPresetSamples('tone')
  assert.ok(encodePredictionBlock(tone, 'linear').block.residualBits.length + 8 <
    encodePredictionBlock(tone, 'fixed-2').block.residualBits.length)

  assert.deepEqual(losslessMagnitudeDistribution([-4, -1, 0, 3], [0, 0, -2, 4]), [
    { minimum: 0, maximum: 0, original: 1, residual: 2 },
    { minimum: 1, maximum: 1, original: 1, residual: 0 },
    { minimum: 2, maximum: 3, original: 1, residual: 1 },
    { minimum: 4, maximum: 7, original: 1, residual: 1 },
  ])
})

test('bounded model rejects invalid PCM, predictor state, and malformed Rice payloads', () => {
  assert.throws(() => encodePredictionBlock([0], 'fixed-2'), /Sample count/)
  assert.throws(() => encodePredictionBlock(new Int32Array(65), 'fixed-1'), /Sample count/)
  assert.throws(() => encodePredictionBlock([1.5], 'fixed-0'), /signed 32-bit PCM/)
  assert.throws(() => encodePredictionBlock([0x8000_0000], 'fixed-0'), /signed 32-bit PCM/)
  assert.throws(() => encodePredictionBlock([0], 'toString'), /Unknown predictor/)

  const { block } = encodePredictionBlock([0, 1], 'fixed-1')
  assert.throws(() => decodePredictionBlock({ ...block, warmup: [] }), /warm-up/)
  assert.throws(() => decodePredictionBlock({ ...block, residualBits: '00' }), /Truncated/)
  assert.throws(() => decodePredictionBlock({ ...block, riceParameter: 1, residualBits: '1' }), /Truncated/)
  assert.throws(() => decodePredictionBlock({ ...block, residualBits: '11' }), /Trailing/)
  assert.throws(() => decodePredictionBlock({ ...block, residualBits: 's' }), /Invalid bounded/)
  assert.throws(() => decodePredictionBlock({ ...block, residualBits: '0'.repeat(2369) }), /Invalid bounded/)
  assert.throws(() => decodePredictionBlock({ ...block, riceParameter: 35, residualBits: '1' + '1'.repeat(35) }), /exceeds signed 32-bit/)
})
