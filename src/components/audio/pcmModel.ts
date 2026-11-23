declare const unit: unique symbol
type Quantity<Value, Unit> = Value & { readonly [unit]: Unit }

/** Frames per second, equivalently samples per second in each channel. */
export type SampleRate = Quantity<number, 'Hz'>
export type ChannelCount = Quantity<number, 'channels'>
/** Zero-based index along one channel, also the index of its coincident frame. */
export type SampleIndex = Quantity<bigint, 'sample index'>
export type SamplesPerChannel = Quantity<bigint, 'samples per channel'>
export type SampleFrameCount = Quantity<bigint, 'sample frames'>
export type ByteSize = Quantity<bigint, 'bytes'>
export type StorageWidth = 8 | 16 | 24 | 32 | 64
export type ByteOrder = 'little' | 'big'

export type SampleFormat =
  | { kind: 'signed' | 'unsigned'; storageBits: 8 | 16 | 24 | 32; validBits: number }
  | { kind: 'float'; storageBits: 32 | 64 }

function positiveInteger(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer`)
  return value
}

function count(value: bigint | number, name: string) {
  if ((typeof value === 'number' && !Number.isSafeInteger(value)) || value < 0) {
    throw new RangeError(`${name} must be a nonnegative integer. Use bigint above Number.MAX_SAFE_INTEGER`)
  }
  return BigInt(value)
}

export const sampleRateHz = (value: number) => positiveInteger(value, 'Sample rate') as SampleRate
export const channelCount = (value: number) => positiveInteger(value, 'Channel count') as ChannelCount
export const sampleIndex = (value: bigint | number) => count(value, 'Sample index') as SampleIndex
export const sampleFrameCount = (value: bigint | number) => count(value, 'Sample frame count') as SampleFrameCount
export const byteSize = (value: bigint | number) => count(value, 'Byte size') as ByteSize
export const samplesPerChannel = (frames: SampleFrameCount) => count(frames, 'Sample frame count') as SamplesPerChannel

function signedScale(bits: number) {
  if (!Number.isInteger(bits) || bits < 2 || bits > 32) throw new RangeError('Integer precision must be 2 to 32 bits')
  return 2 ** (bits - 1)
}

export function bytesPerSample(format: SampleFormat): ByteSize {
  if (format.kind === 'float') {
    if (format.storageBits !== 32 && format.storageBits !== 64) throw new RangeError('Float storage must use 32 or 64 bits')
  } else {
    if (format.kind !== 'signed' && format.kind !== 'unsigned') throw new RangeError('Unknown PCM sample format')
    if (![8, 16, 24, 32].includes(format.storageBits)) throw new RangeError('Integer storage must use 8, 16, 24 or 32 bits')
    signedScale(format.validBits)
    if (format.validBits > format.storageBits) throw new RangeError('Valid bits exceed storage width')
  }
  return byteSize(format.storageBits / 8)
}

/** Return exact seconds as a ratio in sample-clock units. Fractions are unreduced. */
export function pcmTimeSeconds(position: SampleFrameCount | SampleIndex, rate: SampleRate) {
  return { numerator: count(position, 'Sample position'), denominator: BigInt(sampleRateHz(rate)) }
}

/** PCM payload only. Layout does not change the total for tightly stored channel values. */
export function pcmMetrics(frames: SampleFrameCount, rate: SampleRate, channels: ChannelCount, format: SampleFormat) {
  const perChannel = samplesPerChannel(frames)
  const channelTotal = BigInt(channelCount(channels))
  const sampleBytes = bytesPerSample(format)
  const frameBytes = byteSize(sampleBytes * channelTotal)
  return {
    sampleFrames: frames,
    samplesPerChannel: perChannel,
    scalarSamples: perChannel * channelTotal,
    durationSeconds: pcmTimeSeconds(frames, rate),
    bytesPerSample: sampleBytes,
    bytesPerFrame: frameBytes,
    totalBytes: byteSize(frameBytes * frames),
    bitsPerSecond: 8n * frameBytes * BigInt(rate),
  }
}

/** Round to nearest, with half steps toward positive infinity, then saturate. */
export function quantizeSignedPcm(input: number, bits: number) {
  const scale = signedScale(bits)
  if (!Number.isFinite(input)) throw new RangeError('Amplitude must be finite')
  const rounded = Math.round(input * scale)
  const code = Math.max(-scale, Math.min(scale - 1, rounded)) || 0
  const normalized = code / scale
  return { code, normalized, error: normalized - input, clipped: rounded < -scale || rounded > scale - 1 }
}

function assertByteOrder(order: ByteOrder) {
  if (order !== 'little' && order !== 'big') throw new RangeError('Unknown byte order')
}

export function pcmWordFromBytes(bytes: Uint8Array, format: SampleFormat, order: ByteOrder): bigint {
  assertByteOrder(order)
  if (bytes.length !== Number(bytesPerSample(format))) throw new RangeError('Byte count does not match storage width')
  const ordered = order === 'big' ? bytes : bytes.slice().reverse()
  return ordered.reduce((word, byte) => (word << 8n) | BigInt(byte), 0n)
}

export function pcmWordToBytes(word: bigint, format: SampleFormat, order: ByteOrder): Uint8Array {
  assertByteOrder(order)
  const size = Number(bytesPerSample(format))
  if (word < 0n || word >= 1n << BigInt(format.storageBits)) throw new RangeError('Word exceeds storage width')
  return Uint8Array.from({ length: size }, (_, index) => {
    const byteIndex = order === 'little' ? index : size - 1 - index
    return Number((word >> BigInt(byteIndex * 8)) & 0xffn)
  })
}

/**
 * Encode an integer PCM code or a finite floating-point amplitude.
 * Integer valid bits are left aligned with zero padding in the low bits.
 */
export function pcmValueToWord(value: number, format: SampleFormat): bigint {
  const size = Number(bytesPerSample(format))
  if (!Number.isFinite(value)) throw new RangeError('Enter a finite decimal value')
  if (format.kind === 'float') {
    const view = new DataView(new ArrayBuffer(size))
    if (format.storageBits === 32) {
      if (!Number.isFinite(Math.fround(value))) throw new RangeError('Value overflows Float32')
      view.setFloat32(0, value)
    } else {
      view.setFloat64(0, value)
    }
    return pcmWordFromBytes(new Uint8Array(view.buffer), format, 'big')
  }
  const scale = signedScale(format.validBits)
  const minimum = format.kind === 'signed' ? -scale : 0
  const maximum = minimum + 2 * scale - 1
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`Enter an integer code from ${minimum} to ${maximum}`)
  }
  return BigInt.asUintN(format.validBits, BigInt(value)) << BigInt(format.storageBits - format.validBits)
}

/** Integer amplitudes use a single power-of-two scale. Float words preserve their input bits. */
export function inspectPcmWord(word: bigint, format: SampleFormat) {
  const bigEndian = pcmWordToBytes(word, format, 'big')
  const littleEndian = bigEndian.slice().reverse()
  if (format.kind === 'float') {
    const view = new DataView(bigEndian.buffer)
    const value = format.storageBits === 32 ? view.getFloat32(0) : view.getFloat64(0)
    return { value, normalized: value, bigEndian, littleEndian, signedValue: undefined, padding: 0n }
  }
  const paddingBits = BigInt(format.storageBits - format.validBits)
  const code = word >> paddingBits
  const signedValue = Number(BigInt.asIntN(format.validBits, code))
  const value = format.kind === 'signed' ? signedValue : Number(code)
  const scale = signedScale(format.validBits)
  const centered = format.kind === 'signed' ? value : value - scale
  const padding = word & ((1n << paddingBits) - 1n)
  return { value, normalized: centered / scale, bigEndian, littleEndian, signedValue, padding }
}
