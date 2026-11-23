import { createAudioResampler } from './audioResamplingModel.ts'
import type { ResamplingMethod } from './audioResamplingModel.ts'
import { directDft, oneSidedSpectrum } from './dftSpectrum.ts'

export const comparisonInputRate = 48000
export const comparisonLowToneHz = 1200
export const comparisonMethods = [
  { method: 'nearest', label: 'Nearest', kind: 'input' },
  { method: 'linear', label: 'Linear', kind: 'secondary' },
  { method: 'windowedSinc', label: 'Windowed sinc', kind: 'output' },
] as const

const recordSeconds = 0.01
const low = (seconds: number) => 0.6 * Math.sin(2 * Math.PI * comparisonLowToneHz * seconds)

/** Three coherent records. Measure only the middle one, outside transient edges. */
export function compareResampling(outputRateHz: 16000 | 32000 | 44100 | 48000 | 96000, highToneHz: 6000 | 12000 | 18000) {
  const high = (seconds: number) => 0.35 * Math.sin(2 * Math.PI * highToneHz * seconds)
  const inputCount = comparisonInputRate * recordSeconds
  const outputCount = outputRateHz * recordSeconds
  const input = Array.from({ length: 3 * inputCount }, (_, index) => {
    const seconds = (index - inputCount) / comparisonInputRate
    return low(seconds) + high(seconds)
  })
  const keepHigh = highToneHz < Math.min(comparisonInputRate, outputRateHz) / 2
  const reference = Array.from({ length: outputCount }, (_, index) => {
    const seconds = index / outputRateHz
    return low(seconds) + (keepHigh ? high(seconds) : 0)
  })
  const spectrum = (samples: number[], rate: number) => oneSidedSpectrum(directDft(samples), rate)
  const aliasHz = Math.abs(highToneHz - Math.round(highToneHz / outputRateHz) * outputRateHz)
  const aliasBin = Math.round(aliasHz * recordSeconds)
  const inputRecord = input.slice(inputCount, 2 * inputCount)
  return {
    reference, inputSpectrum: spectrum(inputRecord, comparisonInputRate), aliasHz: keepHigh ? undefined : aliasHz,
    methods: comparisonMethods.map((option) => {
      const resampler = createAudioResampler({ inputRateHz: comparisonInputRate, outputRateHz, method: option.method })
      const output = resampler.push(input).slice(outputCount, 2 * outputCount)
      const meanSquaredError = output.reduce((total, value, index) => total + (value - reference[index]) ** 2, 0) / outputCount
      const bins = spectrum(output, outputRateHz)
      return { ...option, output, meanSquaredError, bins, aliasAmplitude: keepHigh ? undefined : bins[aliasBin].peakAmplitude }
    }),
  }
}

export const stateLabInputRate = 48000
export const stateLabOutputRate = 32000
export const stateLabRadius = 6
export const stateLabSamples = Array.from({ length: 30 }, (_, index) => 0.9 * Math.sin(index * Math.PI / 5))

export function makeResamplerTrace(method: ResamplingMethod, blockSize: 4 | 5 | 8 | 10) {
  const stream = createAudioResampler({ inputRateHz: stateLabInputRate, outputRateHz: stateLabOutputRate, radius: stateLabRadius, method })
  const trace = [{ label: 'Before input', before: stream.snapshot(), after: stream.snapshot(), output: [] as number[] }]
  for (let start = 0; start < stateLabSamples.length; start += blockSize) {
    const block = stateLabSamples.slice(start, start + blockSize)
    const before = stream.snapshot()
    const output = stream.push(block)
    trace.push({ label: `Push [${start}, ${start + block.length})`, before, after: stream.snapshot(), output })
  }
  const before = stream.snapshot()
  const output = stream.flush()
  trace.push({ label: 'Flush end of stream', before, after: stream.snapshot(), output })
  return trace
}
