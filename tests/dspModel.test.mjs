import assert from 'node:assert/strict'
import test from 'node:test'
import { directDft, oneSidedSpectrum } from '../src/components/audio/dftSpectrum.ts'
import {
  compressorEnvelope, compressorTransferDb, designBiquad, filterResponse,
  filterSignal, inspectConvolution, linearConvolve, movingAverage,
} from '../src/components/audio/dspModel.ts'

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} ≈ ${expected}`)
}

test('linear convolution preserves an identity impulse and includes both zero-extended edges', () => {
  const input = [1, 2, 0, -1]
  const h = [0.25, 0.5, 0.25]
  assert.deepEqual(linearConvolve(input, [1]), input)
  assert.deepEqual(linearConvolve([1], h), h)
  assert.deepEqual(linearConvolve(input, h), [0.25, 1, 1.25, 0.25, -0.5, -0.25])

  const first = inspectConvolution(input, h, 0)
  assert.deepEqual(first.terms.map(({ inputIndex, inBounds }) => [inputIndex, inBounds]), [[0, true], [-1, false], [-2, false]])
  const last = inspectConvolution(input, h, 5)
  assert.deepEqual(last.terms.map(({ inputIndex, inBounds, product }) => [inputIndex, inBounds, product]), [
    [5, false, 0], [4, false, 0], [3, true, -0.25],
  ])
  assert.equal(last.output, -0.25)
  assert.throws(() => inspectConvolution(input, h, 6), RangeError)
  assert.throws(() => linearConvolve([], h), RangeError)
  assert.throws(() => linearConvolve([NaN], h), RangeError)
})

test('FIR impulse, null, unity gain, and constant group delay match the five-tap average', () => {
  const fir = movingAverage(5)
  assert.deepEqual(filterSignal([1, 0, 0, 0, 0, 0], fir), [0.2, 0.2, 0.2, 0.2, 0.2, 0])
  close(filterResponse(fir, 8000, 0).magnitude, 1)
  const response = filterResponse(fir, 8000, 2000)
  close(response.magnitude, 0.2)
  close(response.groupDelaySamples, 2)
  const nullResponse = filterResponse(fir, 8000, 1600)
  close(nullResponse.magnitude, 0)
  assert.equal(nullResponse.phaseRadians, null)
  assert.equal(nullResponse.groupDelaySamples, null)
  assert.throws(() => movingAverage(0), RangeError)
})

test('biquad designs match endpoint, design-frequency gain, and phase expectations', () => {
  const sampleRate = 8000
  const center = 1000
  const design = (mode, gain) => designBiquad(mode, sampleRate, center, Math.SQRT1_2, gain)
  const checkGain = (mode, frequency, expected, gain) =>
    close(filterResponse(design(mode, gain), sampleRate, frequency).magnitude, expected)
  checkGain('low-pass', 0, 1)
  checkGain('low-pass', center, Math.SQRT1_2)
  checkGain('low-pass', sampleRate / 2, 0)
  close(filterResponse(design('low-pass'), sampleRate, center).phaseRadians, -Math.PI / 2)
  checkGain('high-pass', 0, 0)
  checkGain('high-pass', center, Math.SQRT1_2)
  checkGain('high-pass', sampleRate / 2, 1)
  checkGain('band-pass', 0, 0)
  checkGain('band-pass', center, 1)
  checkGain('band-pass', sampleRate / 2, 0)
  checkGain('peaking-eq', 0, 1, 6)
  checkGain('peaking-eq', center, 10 ** (6 / 20), 6)
  checkGain('peaking-eq', sampleRate / 2, 1, 6)
  checkGain('peaking-eq', center, 10 ** (-6 / 20), -6)
  assert.throws(() => designBiquad('low-pass', sampleRate, sampleRate / 2, 1), RangeError)
  assert.throws(() => designBiquad('low-pass', sampleRate, center, 0), RangeError)
  assert.throws(() => filterResponse(design('band-pass'), sampleRate, -1), RangeError)
})

test('filtering a tone from rest approaches the analytic response with the correct phase', () => {
  const rate = 8000
  const frequency = 1000
  const filter = designBiquad('low-pass', rate, frequency, Math.SQRT1_2)
  const phase = (index) => 2 * Math.PI * frequency / rate * index
  const input = Array.from({ length: 256 }, (_, index) => Math.cos(phase(index)))
  const output = filterSignal(input, filter)
  close(output[0], filter.feedforward[0])
  for (let index = 200; index < output.length; index++) {
    close(output[index], Math.SQRT1_2 * Math.cos(phase(index) - Math.PI / 2))
  }
})

test('direct DFT returns raw signed coefficients and one-sided scaling handles DC, Nyquist and odd lengths', () => {
  const sampleRate = 8000
  const coefficients = directDft(new Float32Array([1.5, 1, 1.5, -1]))
  close(coefficients[1].real, 0)
  close(coefficients[1].imaginary, -2)
  close(coefficients[3].imaginary, 2)
  const bins = oneSidedSpectrum(coefficients, sampleRate)
  assert.deepEqual(bins.map(({ frequencyHz }) => frequencyHz), [0, 2000, 4000])
  const expectedAmplitudes = [0.75, 1, 0.75]
  expectedAmplitudes.forEach((expected, index) => close(bins[index].peakAmplitude, expected))
  const oddSamples = Array.from({ length: 5 }, (_, index) => 0.3 * Math.cos(2 * Math.PI * 2 * index / 5))
  close(oneSidedSpectrum(directDft(oddSamples), 100)[2].peakAmplitude, 0.3)
  close(oneSidedSpectrum(directDft([1, 0, 0, 0, 0, 0, 0, 0]), sampleRate, 1)[1].peakAmplitude, 2)
  assert.throws(() => directDft([]), RangeError)
  assert.throws(() => directDft(Array(4097).fill(0)), RangeError)
  assert.throws(() => directDft([Infinity]), RangeError)
  assert.throws(() => oneSidedSpectrum(coefficients, 0), RangeError)
  assert.throws(() => oneSidedSpectrum(coefficients, sampleRate, 0), RangeError)
})

const settings = { thresholdDb: -18, ratio: 4, kneeDb: 0, attackMs: 10, releaseMs: 20, makeupDb: 0 }

test('compressor static transfer preserves slope below threshold and blends the soft knee', () => {
  const transfer = (input, overrides) => compressorTransferDb(input, { ...settings, ...overrides })
  assert.equal(transfer(-36), -36)
  assert.equal(transfer(-18), -18)
  assert.equal(transfer(-6), -15)
  assert.equal(transfer(-6, { ratio: 1, makeupDb: 3 }), -3)
  assert.equal(transfer(-22, { kneeDb: 8 }), -22)
  assert.equal(transfer(-18, { kneeDb: 8, makeupDb: 2 }), -16.75)
  assert.equal(transfer(-14, { kneeDb: 8 }), -17)
  assert.equal(transfer(-Infinity, { makeupDb: 10 }), -Infinity)
  assert.throws(() => transfer(0, { ratio: 0.5 }), RangeError)
  assert.throws(() => compressorTransferDb(0, {}), RangeError)
  assert.throws(() => transfer(Infinity), RangeError)
})

test('compressor envelope reaches the expected attack and release fractions and handles instant updates', () => {
  const levels = [...Array(10).fill(-2), ...Array(20).fill(-36)]
  const envelope = compressorEnvelope(levels, 1000, settings)
  const attackAfter10ms = -12 * (1 - Math.exp(-1))
  close(envelope[0].gainDb, -12 * (1 - Math.exp(-0.1)))
  close(envelope[9].gainDb, attackAfter10ms)
  close(envelope[29].gainDb, attackAfter10ms * Math.exp(-1))
  assert.equal(envelope[0].targetGainDb, -12)
  assert.equal(envelope[10].targetGainDb, 0)
  const immediate = compressorEnvelope([-2, -Infinity, -36], 1000, { ...settings, attackMs: 0, releaseMs: 0, makeupDb: 3 })
  assert.deepEqual(immediate.map(({ outputDb }) => outputDb), [-11, -Infinity, -33])
  assert.throws(() => compressorEnvelope(levels, -1000, settings), RangeError)
  assert.throws(() => compressorEnvelope([NaN], 1000, settings), RangeError)
  assert.throws(() => compressorEnvelope(levels, 1000, { ...settings, releaseMs: -1 }), RangeError)
})
