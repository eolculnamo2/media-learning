export interface ComplexCoefficient {
  real: number
  imaginary: number
}

export interface SpectrumBin extends ComplexCoefficient {
  index: number
  frequencyHz: number
  peakAmplitude: number
}

/** Forward DFT of real samples. Full natural bin order, negative exponent, no scaling. */
export function directDft(samples: ArrayLike<number>): ComplexCoefficient[] {
  const size = samples.length
  if (!Number.isInteger(size) || size < 1 || size > 4096) {
    throw new RangeError('The direct DFT requires 1 to 4096 samples')
  }
  const input = Array.from(samples)
  if (!input.every(Number.isFinite)) throw new RangeError('DFT samples must be finite')

  return Array.from({ length: size }, (_, bin) => {
    let real = 0
    let imaginary = 0
    const anglePerSample = -2 * Math.PI * bin / size
    input.forEach((sample, index) => {
      const angle = anglePerSample * index
      real += sample * Math.cos(angle)
      imaginary += sample * Math.sin(angle)
    })
    return { real, imaginary }
  })
}

/**
 * Project a full, unscaled spectrum of real samples to one-sided peak amplitudes.
 * Supply the sum of the window weights for coherent-amplitude normalization of a
 * windowed record, including when the transform has been zero-padded.
 */
export function oneSidedSpectrum(
  coefficients: readonly ComplexCoefficient[],
  sampleRateHz: number,
  normalization = coefficients.length,
): SpectrumBin[] {
  const size = coefficients.length
  if (size === 0 || !Number.isFinite(sampleRateHz) || sampleRateHz <= 0
    || !Number.isFinite(normalization) || normalization <= 0) {
    throw new RangeError('Spectrum requires coefficients, a positive sample rate and positive normalization')
  }
  return Array.from({ length: Math.floor(size / 2) + 1 }, (_, index) => {
    const { real, imaginary } = coefficients[index]
    if (!Number.isFinite(real) || !Number.isFinite(imaginary)) {
      throw new RangeError('Spectrum coefficients must be finite')
    }
    const scale = index === 0 || index * 2 === size ? 1 : 2
    return {
      index,
      frequencyHz: sampleRateHz / size * index,
      real,
      imaginary,
      peakAmplitude: Math.hypot(real, imaginary) / normalization * scale,
    }
  })
}
