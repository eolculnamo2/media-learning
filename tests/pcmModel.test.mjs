import assert from 'node:assert/strict'
import test from 'node:test'
import { adcDefaults, adcTrace, cosineAliasHz, reconstructPcm } from '../src/components/audio/adcModel.ts'
import {
  byteSize, bytesPerSample, channelCount, inspectPcmWord, pcmMetrics, pcmTimeSeconds, pcmValueToWord,
  pcmWordFromBytes, pcmWordToBytes, quantizeSignedPcm, sampleFrameCount, sampleIndex, sampleRateHz,
} from '../src/components/audio/pcmModel.ts'
import { audioChapterNeighbors, audioChapters, buildAudioSearchIndex, searchAudioReference } from '../src/components/audio/referenceIndex.ts'

const u8 = { kind: 'unsigned', validBits: 8, storageBits: 8 }
const s16 = { kind: 'signed', validBits: 16, storageBits: 16 }
const s24 = { kind: 'signed', validBits: 24, storageBits: 24 }
const s24in32 = { ...s24, storageBits: 32 }
const s32 = { kind: 'signed', validBits: 32, storageBits: 32 }
const rate = sampleRateHz(48000)

test('PCM duration is per channel, with exact frame and byte arithmetic', () => {
  const frames = sampleFrameCount(48000)
  const stereo = pcmMetrics(frames, rate, channelCount(2), s16)
  const surround = pcmMetrics(frames, rate, channelCount(6), s16)
  assert.deepEqual(stereo, {
    sampleFrames: 48000n, samplesPerChannel: 48000n, scalarSamples: 96000n,
    durationSeconds: { numerator: 48000n, denominator: 48000n },
    bytesPerSample: 2n, bytesPerFrame: 4n, totalBytes: 192000n, bitsPerSecond: 1536000n,
  })
  assert.deepEqual(surround.durationSeconds, stereo.durationSeconds)
  assert.equal(surround.scalarSamples, 288000n)
  assert.equal(surround.totalBytes, 576000n)
  assert.deepEqual(pcmTimeSeconds(sampleIndex(47999), rate), { numerator: 47999n, denominator: 48000n })
  const huge = 9007199254740993n
  assert.equal(pcmMetrics(sampleFrameCount(huge), rate, channelCount(2), s16).totalBytes, 36028797018963972n)
})

test('signed extrema, unsigned midpoint, and byte order decode known values', () => {
  for (const [format, min, max, minWord, maxWord] of [
    [s16, -32768, 32767, 0x8000n, 0x7fffn],
    [s24, -8388608, 8388607, 0x800000n, 0x7fffffn],
    [s32, -2147483648, 2147483647, 0x80000000n, 0x7fffffffn],
  ]) {
    assert.equal(pcmValueToWord(min, format), minWord)
    assert.equal(pcmValueToWord(max, format), maxWord)
    assert.equal(inspectPcmWord(minWord, format).normalized, -1)
    assert.equal(inspectPcmWord(maxWord, format).normalized, max / -min)
  }
  assert.equal(inspectPcmWord(0n, u8).normalized, -1)
  assert.equal(inspectPcmWord(128n, u8).normalized, 0)
  assert.equal(inspectPcmWord(128n, u8).signedValue, -128)
  assert.equal(inspectPcmWord(255n, u8).normalized, 127 / 128)
  const bytes = Uint8Array.of(0x34, 0x92)
  assert.equal(inspectPcmWord(pcmWordFromBytes(bytes, s16, 'little'), s16).value, -28108)
  assert.equal(inspectPcmWord(pcmWordFromBytes(bytes, s16, 'big'), s16).value, 13458)
  assert.deepEqual(pcmWordToBytes(0x9234n, s16, 'big'), Uint8Array.of(0x92, 0x34))
})

test('24 valid bits can occupy either three packed bytes or four left-aligned bytes', () => {
  assert.equal(pcmValueToWord(-4194304, s24), 0xc00000n)
  assert.equal(pcmValueToWord(-4194304, s24in32), 0xc0000000n)
  assert.deepEqual(pcmWordToBytes(0xc00000n, s24, 'little'), Uint8Array.of(0, 0, 192))
  assert.deepEqual(pcmWordToBytes(0xc0000000n, s24in32, 'little'), Uint8Array.of(0, 0, 0, 192))
  assert.equal(inspectPcmWord(0xc0000000n, s24in32).normalized, -0.5)
  assert.equal(inspectPcmWord(0x000000c0n, s24in32).padding, 192n)
  assert.equal(inspectPcmWord(0x000000c0n, s24in32).value, 0)
  assert.equal(pcmMetrics(sampleFrameCount(48000), rate, channelCount(2), s24).totalBytes, 288000n)
  assert.equal(pcmMetrics(sampleFrameCount(48000), rate, channelCount(2), s24in32).totalBytes, 384000n)
})

test('float precision, signed zero, and non-finite words follow their IEEE encodings', () => {
  const f32 = { kind: 'float', storageBits: 32 }
  const f64 = { kind: 'float', storageBits: 64 }
  assert.equal(pcmValueToWord(-0.5, f32), 0xbf000000n)
  assert.equal(pcmValueToWord(-0.5, f64), 0xbfe0000000000000n)
  assert.equal(pcmValueToWord(1 + 2 ** -24, f32), 0x3f800000n)
  assert.equal(inspectPcmWord(0x3fc00000n, f32).normalized, 1.5)
  assert.ok(Object.is(inspectPcmWord(0x80000000n, f32).value, -0))
  assert.ok(Number.isNaN(inspectPcmWord(0x7fc01234n, f32).value))
  assert.equal(inspectPcmWord(0x7ff0000000000000n, f64).value, Infinity)
  assert.throws(() => pcmValueToWord(1e40, f32), /overflows/)
})

test('quantizer rounds ties upward, bounds unsaturated error, and clips instead of wrapping', () => {
  assert.deepEqual(quantizeSignedPcm(1.25, 4), { code: 7, normalized: 0.875, error: -0.375, clipped: true })
  assert.deepEqual(quantizeSignedPcm(-1.25, 4), { code: -8, normalized: -1, error: 0.25, clipped: true })
  assert.equal(quantizeSignedPcm(-0.0625, 4).code, 0)
  assert.equal(quantizeSignedPcm(0.0625, 4).code, 1)
  assert.equal(quantizeSignedPcm(1, 32).code, 2147483647)
  for (let code = -8; code <= 7; code++) {
    const input = (code + 0.499) / 8
    const sample = quantizeSignedPcm(input, 4)
    assert.equal(sample.code, code)
    assert.ok(Math.abs(sample.error) <= 0.0625)
    assert.equal(sample.clipped, false)
  }
})

test('6 kHz and 2 kHz cosines have equal 8 kHz samples, while anti-alias filtering removes 6 kHz', () => {
  const high = adcTrace({ ...adcDefaults, frequencyHz: 6000 })
  const low = adcTrace({ ...adcDefaults, frequencyHz: 2000 })
  assert.equal(cosineAliasHz(6000, adcDefaults.sampleRate), 2000)
  assert.equal(cosineAliasHz(18000, adcDefaults.sampleRate), 2000)
  assert.equal(high.aliasHz, 2000)
  assert.deepEqual(high.samples, low.samples)
  assert.deepEqual(high.samples.slice(0, 4).map(({ code }) => code), [6, 0, -6, 0])
  assert.deepEqual(high.samples.slice(0, 4).map(({ measured }) => Math.round(measured * 10) || 0), [8, 0, -8, 0])
  for (const sample of high.samples) {
    const direct = 0.8 * Math.cos(2 * Math.PI * 6000 * sample.timeSeconds)
    assert.ok(Math.abs(direct - sample.measured) < 1e-12)
    assert.equal(high.points[sample.index * 32].reconstruction, sample.normalized)
  }
  assert.ok(Math.abs(high.points[16].reference - low.points[16].reference) > 1)
  assert.equal(high.points[16].reconstruction, low.points[16].reconstruction)
  const filtered = adcTrace({ ...adcDefaults, frequencyHz: 6000, antiAlias: true })
  assert.deepEqual(filtered.filteredHz, [6000])
  assert.ok(filtered.samples.every(({ code }) => code === 0))
  const twoTone = adcTrace({ ...adcDefaults, frequencyHz: 2500, signal: 'two-tone', antiAlias: true })
  assert.deepEqual(twoTone.filteredHz, [5000])
  assert.ok(Math.abs(twoTone.samples[0].measured - 0.6) < 1e-12)
  assert.ok(Math.abs(reconstructPcm([{ index: 0, amplitude: 1 }], 0.5) - 2 / Math.PI) < 1e-12)
})

test('invalid rate, counts, widths, formats and byte inputs fail explicitly', () => {
  assert.throws(() => sampleRateHz(0), /sample rate/i)
  assert.throws(() => channelCount(2.2), /channel count/i)
  assert.throws(() => sampleIndex(-1n), /sample index/i)
  assert.throws(() => sampleFrameCount(Number.MAX_SAFE_INTEGER + 1), /bigint/)
  assert.throws(() => byteSize(-1n), /byte size/i)
  assert.throws(() => bytesPerSample({ ...s16, validBits: 20 }), /exceed/)
  assert.throws(() => bytesPerSample({ kind: 'float', storageBits: 24 }), /float storage/i)
  assert.throws(() => pcmWordFromBytes(Uint8Array.of(0), s16, 'little'), /byte count/i)
  assert.throws(() => pcmWordToBytes(65536n, s16, 'big'), /storage width/)
  assert.throws(() => pcmWordToBytes(0n, s16, 'middle'), /byte order/i)
  assert.throws(() => pcmValueToWord(32768, s16), /integer code/)
  assert.throws(() => quantizeSignedPcm(Infinity, 16), /finite/)
  assert.throws(() => quantizeSignedPcm(0, 1), /precision/)
  assert.throws(() => adcTrace({ ...adcDefaults, amplitude: -0.1 }), /amplitude/)
  assert.throws(() => cosineAliasHz(1000.1, rate), /frequency/i)
})

test('the PCM chapter follows The Audio Universe and the labs resolve from search', () => {
  const chapter = audioChapterNeighbors(audioChapters, 'digital-audio-and-pcm')
  const index = buildAudioSearchIndex(audioChapters)
  assert.equal(chapter.previous.slug, 'the-audio-universe')
  assert.equal(searchAudioReference(index, 'nyquist sinc')[0].anchor, 'adc-simulator')
  assert.equal(searchAudioReference(index, 'endianness')[0].anchor, 'pcm-inspector')
})
