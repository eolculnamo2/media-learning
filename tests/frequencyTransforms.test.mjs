import assert from 'node:assert/strict'
import test from 'node:test'
import { directDft } from '../src/components/audio/dftSpectrum.ts'
import {
  analysisWindow, radix2Fft, shortTimeSpectrum, transformPresets, transformSignal,
} from '../src/components/audio/frequencyTransforms.ts'
import { lappedMdct } from '../src/components/audio/mdctModel.ts'

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} to be within ${tolerance} of ${expected}`)
}

const rate = 8000
const toneOptions = {
  sampleRateHz: rate, length: 512, frequencyHz: 1000,
  secondFrequencyHz: 1062.5, amplitude: 0.75, secondAmplitude: 0.5,
}

test('radix-2 result matches every direct DFT bin, including imaginary sign and order', () => {
  for (const size of [1, 2, 8, 32, 256]) {
    const input = Float64Array.from({ length: size }, (_, index) => Math.cos(index * 0.317) + index / size)
    const expected = directDft(input)
    radix2Fft(input).forEach(({ real, imaginary }, index) => {
      near(real, expected[index].real)
      near(imaginary, expected[index].imaginary)
    })
  }
  const quarterCycle = radix2Fft([0, 1, 0, -1])
  near(quarterCycle[1].imaginary, -2)
  near(quarterCycle[3].imaginary, 2)
})

test('STFT selects full windows with explicit starts, midpoints, peaks, and phase', () => {
  const input = Array.from({ length: 515 }, (_, n) => 0.75 * Math.cos(Math.PI * n / 4 + Math.PI / 3))
  const result = shortTimeSpectrum(input, {
    sampleRateHz: rate, windowLength: 256, transformSize: 256, hop: 128, window: 'rectangular',
  })
  assert.deepEqual(result.frames.map(({ start }) => start), [0, 128, 256])
  near(result.frames[1].centerSeconds, 255.5 / rate)
  near(result.frames[1].bins[32].frequencyHz, 1000)
  near(result.frames[1].bins[32].real, 48)
  near(result.frames[1].bins[32].imaginary, 48 * Math.sqrt(3))
  near(result.frames[1].bins[32].peakAmplitude, 0.75)
})

test('padded FFT changes the bin grid while window support determines main-lobe width', () => {
  const input = transformSignal({ ...toneOptions, preset: 'constant' })
  const options = { sampleRateHz: rate, windowLength: 256, hop: 128 }
  for (const [window, gain, width] of [['rectangular', 1, 62.5], ['hann', 0.5, 125], ['blackman', 0.42, 187.5]]) {
    const short = shortTimeSpectrum(input, { ...options, transformSize: 256, window })
    const padded = shortTimeSpectrum(input, { ...options, transformSize: 1024, window })
    near(short.coherentGain, gain)
    near(padded.binSpacingHz, 7.8125)
    near(short.binSpacingHz, 31.25)
    near(short.mainLobeWidthHz, width)
    near(padded.mainLobeWidthHz, width)
    near(short.frames[0].bins[32].peakAmplitude, 0.75)
    near(padded.frames[0].bins[128].peakAmplitude, 0.75)
    near(padded.frames[0].bins[128 + width / (2 * padded.binSpacingHz)].peakAmplitude, 0)
  }
  const long = shortTimeSpectrum(input, { ...options, windowLength: 512, transformSize: 512, window: 'rectangular' })
  near(long.mainLobeWidthHz, 31.25)
})

test('synthetic presets are finite and repeatable, with a labeled centered impulse', () => {
  for (const preset of Object.keys(transformPresets)) {
    const options = { ...toneOptions, preset }
    const signal = transformSignal(options)
    assert.equal(signal.length, 512)
    assert.ok(signal.every(Number.isFinite))
    assert.deepEqual(signal, transformSignal(options))
  }
  const impulse = transformSignal({ ...toneOptions, preset: 'impulse' })
  assert.deepEqual([...impulse].filter(Boolean), [0.75])
  assert.equal(impulse[256], 0.75)
})

test('lapped MDCT recovers both edges and a partial final hop with quantization off', () => {
  const signal = Float64Array.from({ length: 177 }, (_, index) => 0.2 + 0.7 * Math.sin(index / 10))
  for (const advance of [2, 32, 64, 128]) {
    const model = lappedMdct(signal, advance)
    assert.equal(model.reconstructed.length, signal.length)
    assert.equal(model.blocks[0].start, -advance)
    assert.equal(model.blocks.at(-1).start, Math.floor((signal.length - 1) / advance) * advance)
    assert.ok(model.blocks.every(({ coefficients, inverse }) => coefficients.length === advance && inverse.length === 2 * advance))
    for (let n = 0; n < advance; n++) near(model.weights[n] ** 2 + model.weights[n + advance] ** 2, 1)
    near(model.maxAbsoluteError, 0)
    near(model.reconstructed[0], signal[0])
    near(model.reconstructed.at(-1), signal.at(-1))
  }
  near(lappedMdct([1], 32).reconstructed[0], 1)
})

test('MDCT impulse folds within individual blocks and adjacent synthesis terms cancel', () => {
  const signal = Float64Array.from({ length: 61 }, (_, n) => n === 25 ? 0.6 : 0)
  const advance = 16
  const model = lappedMdct(signal, advance)
  const earlier = model.blocks[1].synthesis.slice(advance)
  const later = model.blocks[2].synthesis.slice(0, advance)
  const folded = earlier.findIndex((value, n) => n !== 25 - advance && Math.abs(value) > 0.01)
  assert.ok(folded >= 0, 'the isolated block retains a nonzero folded term')
  near(earlier[folded] + later[folded], 0)
  near(model.reconstructed[25], 0.6)

  const step = 0.25
  const quantized = lappedMdct(signal, advance, step)
  assert.ok(quantized.maxAbsoluteError > 0.01)
  quantized.blocks.forEach(({ coefficients, codedCoefficients }) => codedCoefficients.forEach((value, bin) => {
    assert.ok(Number.isInteger(value / step))
    assert.ok(Math.abs(value - coefficients[bin]) <= step / 2)
  }))
})

test('transform boundaries reject malformed input and excessive work', () => {
  for (const input of [[], [0, 1, 2], [NaN], new Float64Array(8192)]) {
    assert.throws(() => radix2Fft(input), RangeError)
  }
  assert.throws(() => analysisWindow('triangle', 64), RangeError)
  const options = { sampleRateHz: rate, windowLength: 32, transformSize: 64, hop: 16, window: 'hann' }
  assert.throws(() => shortTimeSpectrum([1, 2], options), RangeError)
  assert.throws(() => shortTimeSpectrum(Array(32).fill(Infinity), options), RangeError)
  assert.throws(() => shortTimeSpectrum(Array(32).fill(0), { ...options, hop: 1 }), RangeError)
  assert.throws(() => shortTimeSpectrum(Array(32).fill(0), { ...options, sampleRateHz: 0 }), RangeError)
  assert.throws(() => shortTimeSpectrum(new Float64Array(8192), { ...options, transformSize: 4096 }), RangeError)
  assert.throws(() => transformSignal({ ...toneOptions, preset: 'constant', frequencyHz: rate / 2 }), RangeError)
  for (const [samples, advance, step] of [[[1], 3, 0], [[1], 32, -1], [[1], 32, 1e-14], [[NaN], 32, 0], [[], 32, 0]]) {
    assert.throws(() => lappedMdct(samples, advance, step), RangeError)
  }
})
