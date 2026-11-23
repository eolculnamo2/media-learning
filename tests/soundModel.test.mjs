import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  combinePressureTones, harmonicComponents, harmonicPressureAt, pressureMarkers, pressureOscillator,
  soundPressureLevelDb, soundPreviewSamples, soundWaveUnits,
} from '../src/components/audio/soundModel.ts'

const tone = { frequencyHz: 500, peakPressurePa: 1, phaseDegrees: 0 }

function closeTo(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${actual} to be within ${tolerance} of ${expected}`)
}

test('500 Hz travels 0.686 m in one 2 ms cycle at 343 m/s', () => {
  assert.deepEqual(soundWaveUnits(500), { periodSeconds: 0.002, wavelengthMeters: 0.686 })
  assert.deepEqual(soundWaveUnits(1000, 1500), { periodSeconds: 0.001, wavelengthMeters: 1.5 })
})

test('phase changes the marker times without changing period', () => {
  const phaseShift = { ...tone, phaseDegrees: 90 }
  const at = pressureOscillator(phaseShift)
  const peak = pressureMarkers(phaseShift, 'Positive peaks')
  const crossing = pressureMarkers(phaseShift, 'Zero crossings')
  const period = pressureMarkers(phaseShift, 'Period')
  assert.deepEqual(peak, { firstSeconds: 0, secondSeconds: 0.002, spacingSeconds: 0.002, pressurePa: 1 })
  assert.deepEqual(crossing, { firstSeconds: 0.0005, secondSeconds: 0.0015, spacingSeconds: 0.001, pressurePa: 0 })
  closeTo(period.firstSeconds, 0.0015)
  closeTo(period.secondSeconds, 0.0035)
  closeTo(at(peak.secondSeconds), 1)
  closeTo(at(crossing.firstSeconds), 0)
  assert.ok(at(period.firstSeconds + 1e-6) > 0)
  assert.deepEqual(pressureMarkers({ ...tone, phaseDegrees: 360 }, 'Period'), pressureMarkers(tone, 'Period'))
})

test('same-frequency tones add and cancel in pascals while unequal tones retain both frequencies', () => {
  const opposite = { ...tone, phaseDegrees: 180 }
  const coherent = combinePressureTones(tone, tone)
  const partial = combinePressureTones(tone, { ...opposite, peakPressurePa: 0.5 })
  const cancelled = combinePressureTones(tone, opposite)
  const quadrature = combinePressureTones(tone, { ...tone, phaseDegrees: 90 })
  const different = combinePressureTones(tone, { ...tone, frequencyHz: 1000 })
  closeTo(coherent.peakPa, 2)
  closeTo(coherent.pressureAt(0.0005), 2)
  closeTo(coherent.wholeCycleRmsPa, Math.SQRT2)
  closeTo(partial.peakPa, 0.5)
  closeTo(partial.pressureAt(0.0005), 0.5)
  closeTo(cancelled.peakPa, 0)
  for (let index = 0; index <= 80; index++) closeTo(cancelled.pressureAt(index / 10000), 0)
  closeTo(quadrature.peakPa, Math.SQRT2)
  assert.equal(different.peakPa, undefined)
  closeTo(different.wholeCycleRmsPa, 1)
  closeTo(different.pressureAt(0.00025), 1 + Math.SQRT1_2)
})

test('configured harmonics preserve absences, phase, frequency, and coefficient falloff', () => {
  const square = harmonicComponents('Square', 250, 3)
  const triangle = harmonicComponents('Triangle', 250, 3)
  const sawtooth = harmonicComponents('Sawtooth', 250, 3)
  assert.deepEqual(square.map(({ frequencyHz }) => frequencyHz), [250, 500, 750])
  assert.equal(square[1].sineCoefficientPa, 0)
  assert.equal(triangle[1].sineCoefficientPa, 0)
  closeTo(square[2].sineCoefficientPa / square[0].sineCoefficientPa, 1 / 3)
  closeTo(triangle[2].sineCoefficientPa / triangle[0].sineCoefficientPa, -1 / 9)
  closeTo(sawtooth[1].sineCoefficientPa / sawtooth[0].sineCoefficientPa, -1 / 2)
  closeTo(harmonicPressureAt(triangle, 0.001), 80 / (9 * Math.PI ** 2))
  closeTo(harmonicPressureAt(sawtooth, 0.00037), harmonicPressureAt(sawtooth, 0.00437))
})

test('pressure level uses RMS relative to 20 micropascals', () => {
  closeTo(soundPressureLevelDb(20e-6), 0)
  closeTo(soundPressureLevelDb(1 / Math.SQRT2), 90.96910013008056)
  closeTo(soundPressureLevelDb(40e-6), 6.020599913279624)
  assert.equal(soundPressureLevelDb(0), -Infinity)
})

test('preview has fixed low gain and faded endpoints', () => {
  const samples = soundPreviewSamples(48000, pressureOscillator(tone))
  assert.equal(samples.length, 96000)
  closeTo(samples[0], 0)
  closeTo(samples.at(-1), 0)
  closeTo(samples[48024], 0.015, 1e-8)
  closeTo(samples[24], 0.000375, 1e-8)
  const cancellation = combinePressureTones(tone, { ...tone, phaseDegrees: 180 })
  const cancelledSamples = soundPreviewSamples(8000, cancellation.pressureAt)
  assert.ok(cancelledSamples.every((value) => Math.abs(value) < 1e-12))
})

test('lab model rejects malformed frequencies, phases, pressures, and harmonic counts', () => {
  assert.throws(() => soundWaveUnits(0), RangeError)
  assert.throws(() => soundWaveUnits(440, -1), RangeError)
  assert.throws(() => pressureOscillator({ ...tone, peakPressurePa: -1 }), RangeError)
  assert.throws(() => pressureMarkers({ ...tone, phaseDegrees: Infinity }, 'Period'), RangeError)
  assert.throws(() => harmonicComponents('Sine', 250, 1), RangeError)
  assert.throws(() => harmonicComponents('Triangle', NaN, 1), RangeError)
  assert.throws(() => harmonicComponents('Sawtooth', 250, 2.5), RangeError)
  assert.throws(() => harmonicComponents('Sawtooth', 250, 22), RangeError)
  assert.throws(() => soundPressureLevelDb(-1), RangeError)
  assert.throws(() => soundPreviewSamples(8000.5, () => 0), RangeError)
})
