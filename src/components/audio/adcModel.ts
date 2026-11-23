import { quantizeSignedPcm, sampleRateHz } from './pcmModel.ts'
import type { SampleRate } from './pcmModel.ts'

export interface AdcSettings {
  signal: 'tone' | 'two-tone'
  frequencyHz: number
  amplitude: number
  sampleRate: SampleRate
  bits: number
  antiAlias: boolean
}

export const adcDefaults: AdcSettings = {
  signal: 'tone', frequencyHz: 1000, amplitude: 0.8, sampleRate: sampleRateHz(8000), bits: 4, antiAlias: false,
}

/** Zero-phase cosines at these two frequencies agree at every sample instant. */
export function cosineAliasHz(frequencyHz: number, rate: SampleRate) {
  sampleRateHz(rate)
  if (!Number.isSafeInteger(frequencyHz) || frequencyHz < 0) throw new RangeError('Frequency must be a nonnegative integer in Hz')
  const wrapped = frequencyHz % rate
  return Math.min(wrapped, rate - wrapped)
}

function cosineAtSample(index: number, frequencyHz: number, rate: SampleRate) {
  const foldedHz = cosineAliasHz(frequencyHz, rate)
  return Math.cos(2 * Math.PI * ((index * foldedHz) % rate) / rate)
}

export function sinc(sampleOffset: number) {
  if (sampleOffset === 0) return 1
  if (Number.isInteger(sampleOffset)) return 0
  const radians = Math.PI * sampleOffset
  return Math.sin(radians) / radians
}

interface IndexedAmplitude { index: number; amplitude: number }

/** Reconstruct a finite sample record with ideal low-pass kernels and zero exterior samples. */
export function reconstructPcm(samples: readonly IndexedAmplitude[], samplePosition: number) {
  return samples.reduce((sum, sample) => sum + sample.amplitude * sinc(samplePosition - sample.index), 0)
}

export function adcTrace(settings: AdcSettings) {
  const { signal, frequencyHz, amplitude, sampleRate, bits, antiAlias } = settings
  const aliasHz = cosineAliasHz(frequencyHz, sampleRate)
  if (frequencyHz === 0 || frequencyHz > 100000) throw new RangeError('Simulator frequency must be 1 to 100,000 Hz')
  if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 2) throw new RangeError('Simulator amplitude must be 0 to 2')
  if (signal !== 'tone' && signal !== 'two-tone') throw new RangeError('Unknown signal')

  const nyquistHz = sampleRate / 2
  const tones = signal === 'tone'
    ? [{ hz: frequencyHz, gain: amplitude }]
    : [{ hz: frequencyHz, gain: amplitude * 0.75 }, { hz: frequencyHz * 2, gain: amplitude * 0.25 }]
  const passedTones = antiAlias ? tones.filter(({ hz }) => hz < nyquistHz) : tones
  const voltagesAt = (timeSeconds: number) => tones.reduce((sum, { hz, gain }) => sum + gain * Math.cos(2 * Math.PI * hz * timeSeconds), 0)
  const sampleAt = (index: number) => {
    const measured = passedTones.reduce((sum, { hz, gain }) => sum + gain * cosineAtSample(index, hz, sampleRate), 0)
    return { index, timeSeconds: index / sampleRate, measured, ...quantizeSignedPcm(measured, bits) }
  }

  const visibleIntervals = 24
  const guardSamples = 32
  const extended = Array.from({ length: visibleIntervals + 1 + 2 * guardSamples }, (_, i) => sampleAt(i - guardSamples))
  const samples = extended.slice(guardSamples, guardSamples + visibleIntervals + 1)
  const kernels = extended.map(({ index, normalized }) => ({ index, amplitude: normalized }))
  const showAlias = signal === 'tone' && frequencyHz > nyquistHz
  const points = Array.from({ length: visibleIntervals * 32 + 1 }, (_, offset) => {
    const samplePosition = offset / 32
    const timeSeconds = samplePosition / sampleRate
    return {
      timeSeconds,
      reference: voltagesAt(timeSeconds),
      reconstruction: reconstructPcm(kernels, samplePosition),
      alias: showAlias ? amplitude * Math.cos(2 * Math.PI * aliasHz * timeSeconds) : undefined,
    }
  })
  return {
    samples, points, nyquistHz, aliasHz, filteredHz: tones.filter((tone) => !passedTones.includes(tone)).map(({ hz }) => hz),
    guardSamples, clippingCount: samples.filter(({ clipped }) => clipped).length,
    rmsError: Math.sqrt(samples.reduce((sum, { error }) => sum + error ** 2, 0) / samples.length),
  }
}
