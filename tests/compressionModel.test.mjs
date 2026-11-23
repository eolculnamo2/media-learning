import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  compressionAdvance, compressionHeaderBits, compressionMaxBits, compressionPresets, decodeCompressionBlock, modelAudioCompression,
} from '../src/components/audio/compressionModel.ts'
import { lappedMdct, synthesizeMdctBlock } from '../src/components/audio/mdctModel.ts'

const close = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} differs from ${expected}`)
const bandCost = (bands, allocation) => bands.reduce((sum, { error, threshold }) => sum + error / (allocation === 'masking' ? threshold : 1), 0)

test('decodes independent signed Rice words and restores their modeled coefficient scale', () => {
  const decoded = decodeCompressionBlock('010000000000' + '0101' + '100' + '110' + '111')
  assert.deepEqual(decoded.levels, [2, 0, 0, 0])
  assert.deepEqual([...decoded.indices], [-3, 0, 1, -2, ...new Array(12).fill(0)])
  assert.deepEqual([...decoded.coefficients], [...decoded.indices])
  assert.deepEqual(decoded.words.slice(0, 5), ['0101', '100', '110', '111', ''])
})

test('rejects invalid budgets, unknown presets, and malformed teaching blocks', () => {
  for (const budget of [11, 193, 12.5, NaN]) assert.throws(() => modelAudioCompression('close-tones', budget, 'masking'), RangeError)
  assert.throws(() => modelAudioCompression('unexpected', 48, 'masking'), RangeError)
  assert.throws(() => modelAudioCompression('close-tones', 48, 'unexpected'), RangeError)
  for (const bits of ['', '0'.repeat(193), '00000000000x', '111000000000', '001000000000000', '0000000000001']) {
    assert.throws(() => decodeCompressionBlock(bits), RangeError)
  }
})

test('conserves budgets, and encodes deterministically including leading and trailing windows', () => {
  for (const preset of Object.keys(compressionPresets)) {
    const run = modelAudioCompression(preset, 48, 'masking')
    assert.deepEqual(run, modelAudioCompression(preset, 48, 'masking'))
    assert.deepEqual(run.blocks.map(({ start }) => start), [-16, 0, 16, 32, 48])
    assert.ok(run.blocks[0].samples.slice(0, 16).every((value) => value === 0))
    assert.ok(run.blocks.at(-1).samples.slice(16).every((value) => value === 0))
    for (const { encoded, decoded } of run.blocks) {
      const payloadBits = encoded.bands.reduce((total, band) => total + band.payloadBits, 0)
      assert.equal(encoded.header.length, compressionHeaderBits)
      assert.equal(encoded.payload.length, payloadBits)
      assert.ok(encoded.bits.length <= 48)
      assert.equal(decoded.words.join(''), encoded.payload)
      assert.deepEqual(decoded, decodeCompressionBlock(encoded.bits))
    }
  }
})

test('compares each selected solution with an independent enumeration of band levels', () => {
  const budget = 48
  for (const allocation of ['masking', 'energy']) {
    const { coefficients, encoded } = modelAudioCompression('close-tones', budget, allocation).blocks[2]
    let bestCost = Infinity
    let bestBitCount = Infinity
    for (let combination = 0; combination < 7 ** 4; combination++) {
      let bits = 12
      let cost = 0
      for (let band = 0; band < 4; band++) {
        const level = Math.floor(combination / 7 ** band) % 7
        const step = level ? 2 ** (2 - level) : 0
        let error = 0
        for (const value of coefficients.slice(4 * band, 4 * band + 4)) {
          const index = level ? Math.sign(value) * Math.floor(Math.abs(value / step) + 0.5) : 0
          const unsigned = index < 0 ? -2 * index - 1 : 2 * index
          if (level) bits += 3 + (unsigned >>> 2)
          error += (value - index * step) ** 2
        }
        cost += error / (allocation === 'masking' ? encoded.bands[band].threshold : 1)
      }
      if (bits <= budget && (cost < bestCost || (cost === bestCost && bits < bestBitCount))) {
        bestCost = cost
        bestBitCount = bits
      }
    }
    close(bandCost(encoded.bands, allocation), bestCost)
    assert.equal(encoded.bits.length, bestBitCount)
  }
})

test('masking and unweighted allocation differ at a fixed rate, and each objective improves with more options', () => {
  const masking = modelAudioCompression('close-tones', 48, 'masking')
  const energy = modelAudioCompression('close-tones', 48, 'energy')
  const maskedBands = masking.blocks[2].encoded.bands
  const unweightedBands = energy.blocks[2].encoded.bands
  assert.deepEqual(maskedBands.map(({ payloadBits }) => payloadBits), [12, 12, 12, 0])
  assert.deepEqual(unweightedBands.map(({ payloadBits }) => payloadBits), [17, 18, 0, 0])
  assert.ok(bandCost(maskedBands, 'masking') < bandCost(unweightedBands, 'masking'))
  assert.ok(bandCost(unweightedBands, 'energy') < bandCost(maskedBands, 'energy'))
  assert.ok(energy.rmsError < masking.rmsError)
  for (const allocation of ['masking', 'energy']) {
    for (const preset of Object.keys(compressionPresets)) {
      const budgets = [compressionHeaderBits, 36, 48, 72, 96, 144, compressionMaxBits]
      const runs = budgets.map((budget) => modelAudioCompression(preset, budget, allocation))
      const costs = runs.map(({ blocks }) => blocks.map(({ encoded }) => bandCost(encoded.bands, allocation)))
      for (let i = 1; i < costs.length; i++) assert.ok(costs[i].every((cost, block) => cost <= costs[i - 1][block] + 1e-12))
      assert.ok(runs[0].reconstructed.every((sample) => sample === 0))
      assert.ok(runs.at(-1).rmsError < runs[0].rmsError)
    }
  }
})

test('overlap-add uses decoded coefficients and preserves the sample interval', () => {
  const run = modelAudioCompression('transient', 96, 'energy')
  assert.equal(run.reconstructed.length, 64)
  assert.ok(Math.abs(run.error[36]) > 1e-3, 'fixed-window quantization error reaches a pre-attack sample')
  for (let n = 0; n < run.input.length; n++) {
    const covering = run.blocks.filter(({ start }) => start <= n && n < start + 2 * compressionAdvance)
    assert.equal(covering.length, 2)
    const reconstructed = covering.reduce((total, block) => total + block.synthesis[n - block.start], 0)
    close(run.reconstructed[n], reconstructed)
    close(run.error[n], reconstructed - run.input[n])
  }
  const reference = lappedMdct(run.input, compressionAdvance)
  assert.ok(reference.maxAbsoluteError < 1e-12)
  for (const block of reference.blocks) assert.deepEqual(synthesizeMdctBlock(block.coefficients).synthesis, block.synthesis)
  assert.throws(() => synthesizeMdctBlock(Float64Array.of(1, NaN)), RangeError)
})
