import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeHeadroom, compareEqualPeak } from '../src/components/audio/audioQualityModel.ts'

const closeTo = (actual, expected, epsilon = 1e-12) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} is within ${epsilon} of ${expected}`)

test('equal peak windows have independently known RMS values and pulse duration raises energy', () => {
  const comparison = compareEqualPeak(0.8, 4)
  assert.deepEqual(comparison.levels.map(({ peak }) => peak), [0.8, 0.8, 0.8])
  assert.deepEqual(comparison.pulse, [0.8, 0.8, 0.8, 0.8, ...Array(12).fill(0)])
  closeTo(comparison.levels[0].rms, 0.565685424949238)
  closeTo(comparison.levels[1].rms, 0.8)
  closeTo(comparison.levels[2].rms, 0.4)
  closeTo(compareEqualPeak(0.8, 8).levels[2].rmsDbfs - comparison.levels[2].rmsDbfs, 3.01029995664)
})

test('known 48 kHz phase fixture has safe code values with an intersample excursion', () => {
  const result = analyzeHeadroom(0, 0, 0, 16)
  assert.deepEqual(result.samples.slice(0, 4).map(({ saturated }) => saturated.code), [26214, -26214, -26214, 26214])
  closeTo(result.sampleLevel.peak, 0.8)
  closeTo(result.sampleLevel.peakDbfs, -1.93820026016, 1e-11)
  closeTo(result.quarterGrid[6].mixed, -1.131370849898476)
  closeTo(result.quarterGridPeak, 1.131370849898476)
  assert.equal(result.clippedFrames, 0)
})

test('dB gain and coherent mixing multiply the float bus before integer conversion', () => {
  const small = analyzeHeadroom(-6.020599913279624, 0, 0, 16)
  closeTo(small.sampleLevel.peak, 0.4)
  closeTo(small.sampleLevel.rms, 0.4)
  closeTo(small.quarterGridPeak, 0.565685424949238)
  const mixed = analyzeHeadroom(0, 1, 0, 16)
  closeTo(mixed.sampleLevel.peak, 1.6)
  assert.equal(mixed.clippedFrames, 12)
  assert.deepEqual(mixed.samples.slice(0, 2).map(({ roundedCode, saturated, wrappedCode }) =>
    [roundedCode, saturated.code, wrappedCode]), [[52429, 32767, -13107], [-52429, -32768, 13107]])
  assert.equal(analyzeHeadroom(0, 1, 0, 24).samples[0].saturated.code, 8388607)
  assert.ok(analyzeHeadroom(0, 1, 180, 16).samples.every(({ saturated }) => saturated.code === 0))
})

test('fixture controls reject invalid gain, phase, mix and precision and pulse bounds', () => {
  assert.throws(() => compareEqualPeak(NaN, 4), RangeError)
  assert.throws(() => compareEqualPeak(0.8, 0), RangeError)
  assert.throws(() => compareEqualPeak(0.8, 4.2), RangeError)
  assert.throws(() => analyzeHeadroom(Infinity, 0, 0, 16), RangeError)
  assert.throws(() => analyzeHeadroom(0, -0.01, 0, 16), RangeError)
  assert.throws(() => analyzeHeadroom(0, 1, 361, 16), RangeError)
  assert.throws(() => analyzeHeadroom(0, 1, 0, 32), RangeError)
})
