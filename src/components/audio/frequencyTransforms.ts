import { oneSidedSpectrum } from './dftSpectrum.ts'
import type { ComplexCoefficient } from './dftSpectrum.ts'

const maxTransformSize = 4096
const maxSignalLength = 8192

/** Natural bin order, negative forward exponent, unscaled, matching directDft. */
export function radix2Fft(samples: ArrayLike<number>): ComplexCoefficient[] {
  const size = samples.length
  if (!Number.isInteger(size) || size < 1 || size > maxTransformSize || (size & (size - 1)) !== 0) {
    throw new RangeError('FFT size must be a power of two between 1 and 4096')
  }
  const real = new Float64Array(size)
  const imaginary = new Float64Array(size)
  // Stage one expects input in bit-reversed order.
  for (let index = 0, reversed = 0; index < size; index++) {
    const value = samples[index]
    if (!Number.isFinite(value)) throw new RangeError('FFT samples must be finite')
    real[reversed] = value
    let bit = size >> 1
    while (reversed & bit) {
      reversed ^= bit
      bit >>= 1
    }
    reversed ^= bit
  }
  for (let width = 2; width <= size; width *= 2) {
    const half = width / 2
    for (let offset = 0; offset < half; offset++) {
      const angle = -2 * Math.PI * offset / width
      const cosine = Math.cos(angle)
      const sine = Math.sin(angle)
      for (let even = offset; even < size; even += width) {
        const odd = even + half
        const rotatedReal = real[odd] * cosine - imaginary[odd] * sine
        const rotatedImaginary = real[odd] * sine + imaginary[odd] * cosine
        real[odd] = real[even] - rotatedReal
        imaginary[odd] = imaginary[even] - rotatedImaginary
        real[even] += rotatedReal
        imaginary[even] += rotatedImaginary
      }
    }
  }
  return Array.from(real, (value, index) => ({ real: value, imaginary: imaginary[index] }))
}

export const analysisWindows = {
  rectangular: { label: 'Rectangular', nullWidthInBins: 2 },
  hann: { label: 'Hann', nullWidthInBins: 4 },
  blackman: { label: 'Blackman', nullWidthInBins: 6 },
} as const

export type AnalysisWindow = keyof typeof analysisWindows

/** Periodic FFT windows. The normalizer is their sum in linear amplitude units. */
export function analysisWindow(kind: AnalysisWindow, length: number): Float64Array {
  if (!Object.hasOwn(analysisWindows, kind) || !Number.isInteger(length)
    || length < 4 || length > maxTransformSize) {
    throw new RangeError('FFT window requires a supported shape and 4 to 4096 samples')
  }
  return Float64Array.from({ length }, (_, index) => {
    const angle = 2 * Math.PI * index / length
    switch (kind) {
      case 'rectangular': return 1
      case 'hann': return 0.5 - 0.5 * Math.cos(angle)
      case 'blackman': return 0.42 - 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle)
    }
  })
}

interface StftOptions {
  sampleRateHz: number
  windowLength: number
  transformSize: number
  hop: number
  window: AnalysisWindow
}

/** Full windows only. Times describe sample support and the midpoint between the first and last samples. */
export function shortTimeSpectrum(samples: ArrayLike<number>, options: StftOptions) {
  const { sampleRateHz, windowLength, transformSize, hop, window } = options
  if (!Number.isInteger(samples.length) || samples.length < windowLength || samples.length > maxSignalLength
    || !Number.isInteger(windowLength) || windowLength < 4
    || !Number.isInteger(hop) || hop < Math.ceil(windowLength / 4) || hop > windowLength
    || !Number.isInteger(transformSize) || transformSize < windowLength || transformSize > maxTransformSize
    || (transformSize & (transformSize - 1)) !== 0 || !Number.isFinite(sampleRateHz) || sampleRateHz <= 0) {
    throw new RangeError('STFT requires bounded samples, a valid FFT size, a positive rate and a hop from 25% to 100% of the window')
  }
  const frameCount = 1 + Math.floor((samples.length - windowLength) / hop)
  if (frameCount * (transformSize / 2 + 1) > 262_144) {
    throw new RangeError('STFT exceeds the 262,144-bin budget')
  }
  const input = Float64Array.from(samples)
  if (!input.every(Number.isFinite)) throw new RangeError('STFT samples must be finite')
  const weights = analysisWindow(window, windowLength)
  const weightSum = weights.reduce((sum, value) => sum + value, 0)
  const fftInput = new Float64Array(transformSize)
  const frames = Array.from({ length: frameCount }, (_, index) => {
    const start = index * hop
    weights.forEach((weight, offset) => { fftInput[offset] = input[start + offset] * weight })
    return {
      start,
      centerSeconds: (start + (windowLength - 1) / 2) / sampleRateHz,
      bins: oneSidedSpectrum(radix2Fft(fftInput), sampleRateHz, weightSum),
    }
  })
  return {
    frames,
    weights,
    coherentGain: weightSum / windowLength,
    binSpacingHz: sampleRateHz / transformSize,
    mainLobeWidthHz: analysisWindows[window].nullWidthInBins * sampleRateHz / windowLength,
  }
}

export const transformPresets = {
  constant: 'Constant tone',
  pair: 'Close tones',
  sweep: 'Sweep',
  harmonics: 'Harmonics',
  impulse: 'Impulse',
  noise: 'Noise',
  transients: 'Transient-rich',
} as const

export type TransformPreset = keyof typeof transformPresets

interface SignalOptions {
  preset: TransformPreset
  length: number
  sampleRateHz: number
  frequencyHz: number
  secondFrequencyHz: number
  amplitude: number
  secondAmplitude: number
}

/** Synthetic mono PCM values expressed in full-scale units; the sum is not clipped. */
export function transformSignal(options: SignalOptions): Float64Array {
  const { preset, length, sampleRateHz, frequencyHz, secondFrequencyHz, amplitude, secondAmplitude } = options
  if (!Object.hasOwn(transformPresets, preset) || !Number.isInteger(length)
    || length < 1 || length > maxSignalLength || !Number.isFinite(sampleRateHz) || sampleRateHz <= 0
    || ![frequencyHz, secondFrequencyHz].every((value) => Number.isFinite(value) && value > 0 && value < sampleRateHz / 2)
    || ![amplitude, secondAmplitude].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new RangeError('Signal requires a supported preset, a bounded length, tones below Nyquist and amplitudes from 0 to 1')
  }
  const primaryRadians = 2 * Math.PI * frequencyHz / sampleRateHz
  const secondRadians = 2 * Math.PI * secondFrequencyHz / sampleRateHz
  const impulseAt = Math.floor(length / 2)
  let noiseState = 0x36190517

  return Float64Array.from({ length }, (_, index) => {
    const phase = primaryRadians * index
    switch (preset) {
      case 'constant': return amplitude * Math.cos(phase)
      case 'pair': return amplitude * Math.cos(phase) + secondAmplitude * Math.cos(secondRadians * index)
      case 'sweep': {
        // Integrate a linear change in instantaneous frequency across the record.
        const chirpPhase = phase + 0.5 * (secondRadians - primaryRadians) * index * index / Math.max(1, length - 1)
        return amplitude * Math.cos(chirpPhase)
      }
      case 'harmonics': {
        let sum = amplitude * Math.cos(phase)
        for (let harmonic = 2; harmonic <= 6 && harmonic * frequencyHz < sampleRateHz / 2; harmonic++) {
          sum += secondAmplitude / harmonic * Math.cos(harmonic * phase)
        }
        return sum
      }
      case 'impulse': return index === impulseAt ? amplitude : 0
      case 'noise': {
        noiseState = (Math.imul(1664525, noiseState) + 1013904223) >>> 0
        return amplitude * (noiseState / 0x80000000 - 1)
      }
      case 'transients': {
        const burstLength = Math.max(1, Math.floor(length / 4))
        const burstPhase = index % burstLength
        const start = Math.floor(burstLength / 4)
        if (burstPhase < start) return 0
        const sinceAttack = burstPhase - start
        const envelope = Math.exp(-sinceAttack / (burstLength / 9))
        const burstRadians = Math.floor(index / burstLength) % 2 === 0 ? primaryRadians : secondRadians
        return envelope * (amplitude * Math.cos(burstRadians * sinceAttack) + (sinceAttack === 0 ? secondAmplitude : 0))
      }
    }
  })
}
