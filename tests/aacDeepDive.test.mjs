import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bytesFromHex, hexBytes } from '../src/components/audio/aacBitFields.ts'
import { aacAscExamples, aacAdtsExamples } from '../src/components/audio/aacExamples.ts'
import { parseAudioSpecificConfig } from '../src/components/audio/audioSpecificConfig.ts'
import { adtsScanLimits, parseAdtsHeader, scanAdts } from '../src/components/audio/adtsModel.ts'
import { aacTrimTimeline } from '../src/components/audio/aacTraceModel.ts'
import { createBlobByteReader, createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'

const fixture = readFileSync(new URL('./fixtures/aac-lc-48k.aac', import.meta.url))
const asc = (hex) => parseAudioSpecificConfig(bytesFromHex(hex, 64))
const adts = (hex, mode) => parseAdtsHeader(bytesFromHex(hex, 8191), mode)
const fixtureReader = (bytes, signal) => createBlobByteReader(new Blob([bytes]), adtsScanLimits, signal)
const getExample = (examples, id) => examples.find((example) => example.id === id).hex

function pack(fields) {
  const bits = fields.map(([value, width]) => value.toString(2).padStart(width, '0')).join('')
  return hexBytes(Uint8Array.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g), (octet) => parseInt(octet, 2)))
}

test('FFmpeg MP4 extradata declares AAC-LC 48 kHz stereo and backward signaling for absent SBR', () => {
  const decoded = asc('119056e500')
  assert.equal(getExample(aacAscExamples, 'lc'), '11 90 56 E5 00')
  assert.deepEqual(decoded.issues, [])
  assert.equal(decoded.coreObjectType, 2)
  assert.equal(decoded.coreRateHz, 48000)
  assert.equal(decoded.coreChannels, 2)
  assert.equal(decoded.coreSamplesPerAccessUnit, 1024)
  assert.equal(decoded.sbrPresent, false)
  assert.deepEqual(decoded.fields.find((field) => field.name === 'syncExtensionType (SBR)'), {
    name: 'syncExtensionType (SBR)', start: 16, width: 11, value: 0x2b7, bits: '01010110111',
  })
  assert.equal(decoded.remainingBits, 0)
})

test('RFC 6416 hierarchical SBR and PS use the stated core and output rates', () => {
  const cases = ['40005623101fe0', '4001d613101fe0']
  for (const [index, source] of cases.entries()) {
    const bits = [...bytesFromHex(source, 16)].map((byte) => byte.toString(2).padStart(8, '0')).join('')
    const realigned = pack([[parseInt(bits.slice(15, 40), 2), 25]])
    assert.equal(getExample(aacAscExamples, index ? 'he2' : 'he'), realigned)
    const decoded = asc(realigned)
    assert.equal(decoded.coreObjectType, 2)
    assert.equal(decoded.signaledObjectType, index ? 29 : 5)
    assert.equal(decoded.coreRateHz, 24000)
    assert.equal(decoded.extensionRateHz, 48000)
    assert.equal(decoded.coreChannels, index ? 1 : 2)
    assert.equal(decoded.coreSamplesPerAccessUnit, 1024)
    assert.equal(decoded.sbrPresent, true)
    assert.equal(decoded.psPresent, index ? true : undefined)
    assert.deepEqual(decoded.issues, [])
  }
})

test('ASC examples read explicit rates, 960 and 480 frame length flags, and the escaped ELD prefix', () => {
  assert.equal(asc(getExample(aacAscExamples, 'short')).coreSamplesPerAccessUnit, 960)
  const explicit = asc(getExample(aacAscExamples, 'explicit'))
  assert.equal(explicit.coreRateHz, 48000)
  assert.equal(explicit.fields.find(({ name }) => name === 'samplingFrequency').width, 24)
  const lowDelay = asc(getExample(aacAscExamples, 'ld'))
  assert.equal(lowDelay.coreObjectType, 23)
  assert.equal(lowDelay.coreSamplesPerAccessUnit, 480)
  assert.equal(lowDelay.fields.find(({ name }) => name === 'epConfig').value, 0)
  assert.equal(lowDelay.issues.length, 0)
  const eld = asc(getExample(aacAscExamples, 'eld'))
  assert.equal(eld.signaledObjectType, 39)
  assert.equal(eld.coreSamplesPerAccessUnit, 480)
  assert.equal(eld.issues[0].kind, 'unsupported')
  assert.equal(eld.fields[1].start, 5)
  assert.equal(eld.fields[1].width, 6)
})

test('ASC detects bounded input, reserved and truncated fields, config-dependent branches, and trailing bits', () => {
  assert.throws(() => bytesFromHex('A', 64), /complete hexadecimal/)
  assert.throws(() => bytesFromHex('11 '.repeat(65), 64), /at most 64/)
  assert.match(asc('F8').issues[0].message, /Truncated .* escape/)
  assert.match(asc('17 80').issues[0].message, /Truncated samplingFrequency/)
  assert.match(asc(pack([[2, 5], [15, 4], [0, 24], [2, 4], [0, 3]])).issues[0].message, /positive/)
  assert.match(asc('16 90').issues[0].message, /reserved/)
  assert.match(asc('11 C0').issues[0].message, /Channel configuration 8 is reserved/)
  assert.equal(asc('11 80').issues[0].kind, 'unsupported')
  assert.match(asc('11 90 80').issues[0].message, /Additional ASC bits/)
  assert.match(asc('11 92').issues[0].message, /Truncated coreCoderDelay/)
  assert.match(asc('11 90 56 E5').issues[0].message, /Truncated sbrPresentFlag/)
})

test('ASC recognizes trailing SBR and PS sync extensions after supported GA fields', () => {
  const monoCore = [[2, 5], [6, 4], [1, 4], [0, 3]]
  const sync = [[0x2b7, 11], [5, 5], [1, 1], [3, 4], [0x548, 11], [1, 1]]
  const decoded = asc(pack([...monoCore, ...sync]))
  assert.equal(decoded.coreChannels, 1)
  assert.equal(decoded.extensionRateHz, 48000)
  assert.equal(decoded.psPresent, true)
  assert.deepEqual(decoded.issues, [])
})

test('ADTS records agree with independent fixture sizes and sample clock', async () => {
  const reader = fixtureReader(fixture)
  const inspected = await scanAdts(reader)
  assert.equal(inspected.status, 'complete')
  assert.equal(inspected.offset, 348n)
  assert.equal(reader.bytesRequested, 28)
  assert.deepEqual(inspected.records.map(({ offset, end, header }) => [offset, end, header.frameLength]),
    [[0n, 162n, 162], [162n, 235n, 73], [235n, 334n, 99], [334n, 348n, 14]])
  const { header, fields } = inspected.records[0]
  assert.equal(hexBytes(fixture.subarray(0, 7)), getExample(aacAdtsExamples, 'lc'))
  assert.equal(header.rateHz, 48000)
  assert.equal(header.mpegVersion, 4)
  assert.equal(header.channels, 2)
  assert.equal(header.profile, 1)
  assert.equal(header.bufferFullness, 0x7ff)
  assert.equal(header.rawDataBlocks, 1)
  assert.equal(fields.find(({ name }) => name === 'aac_frame_length').start, 30)
  assert.deepEqual(parseAdtsHeader(fixture.subarray(0, 162), 'frame').header, header)
  assert.match(parseAdtsHeader(fixture.subarray(0, 161), 'frame').issues[0].message, /Expected 162 bytes/)
})

test('ADTS distinguishes protection layouts and validates raw block positions', async () => {
  const single = adts(getExample(aacAdtsExamples, 'crc'))
  assert.equal(single.header.headerLength, 9)
  assert.equal(single.header.headerCrc, 0x1234)
  assert.equal(single.fields.at(-1).name, 'crc_check (frame)')
  const multi = adts(getExample(aacAdtsExamples, 'multicrc'))
  assert.equal(multi.header.headerLength, 11)
  assert.equal(multi.fields.at(-2).name, 'raw_data_block_position(1)')
  assert.deepEqual(multi.header.protectedBlocks, [
    { start: 11, end: 13, crcStart: 13 }, { start: 15, end: 17, crcStart: 17 },
  ])
  assert.match(adts('FF F0 4C 80 02 7F FD 00 02 12 34').issues[0].message, /leave room/)
  assert.match(adts('FF F0 4C 80 02 7F FD 00 04 12').issues[0].message, /Truncated crc_check/)
  const complete = bytesFromHex(getExample(aacAdtsExamples, 'multicrc') + ' 00'.repeat(8), 8191)
  const reader = fixtureReader(complete)
  assert.equal((await scanAdts(reader)).status, 'complete')
  assert.equal(reader.bytesRequested, 11)
  assert.match(adts('FF F1 4C 80 02 7F FD').issues[0].message, /unprotected block boundaries/)
})

test('ADTS rejects malformed headers and reports the offset after valid records', async () => {
  for (const [hex, message] of [
    ['FE F1 4C 80 14 5F FC', /syncword/], ['FF F3 4C 80 14 5F FC', /layer/],
    ['FF F9 CC 80 14 5F FC', /reserved for MPEG-2/], ['FF F1 7C 80 14 5F FC', /frequency index 15/],
    ['FF F1 4C 80 00 FF FC', /cannot contain/], ['FF', /Truncated/],
  ]) assert.match(adts(hex).issues[0].message, message)
  const truncated = await scanAdts(fixtureReader(fixture.subarray(0, -1)))
  assert.equal(truncated.status, 'invalid')
  assert.equal(truncated.offset, 334n)
  assert.equal(truncated.records.length, 3)
  assert.match(truncated.detail, /extends past/)
  assert.match((await scanAdts(fixtureReader(Uint8Array.of(0xff)))).detail, /Truncated/)
  assert.match((await scanAdts(fixtureReader(new Uint8Array()))).detail, /empty/)
})

test('ADTS scan limits declared depth and record count without reading payloads', async () => {
  const small = fixture.subarray(0, 162)
  const repeated = Buffer.concat(Array.from({ length: 129 }, () => small))
  const recordLimited = fixtureReader(repeated)
  const byCount = await scanAdts(recordLimited)
  assert.equal(byCount.records.length, 128)
  assert.equal(byCount.status, 'limit')
  assert.equal(recordLimited.bytesRequested, 896)

  const large = Buffer.alloc(8191)
  Buffer.from([0xff, 0xf1, 0x4c, 0x83, 0xff, 0xff, 0xfc]).copy(large)
  const depthLimited = fixtureReader(Buffer.concat(Array.from({ length: 65 }, () => large)))
  const byDepth = await scanAdts(depthLimited)
  assert.equal(byDepth.records.length, 64)
  assert.equal(byDepth.offset, 524224n)
  assert.match(byDepth.detail, /depth/)
  assert.equal(depthLimited.bytesRequested, 65 * 7)
})

test('bounded byte reader protects exact ranges, in-flight budgets, and cancellation', async () => {
  const controller = new AbortController()
  const large = 9007199254740997n
  const ranges = []
  let resolveSlice
  const reader = createBoundedByteReader(large + 2n, (start, end) => {
    ranges.push([start, end])
    return new Promise((resolve) => { resolveSlice = resolve })
  }, { maxReadBytes: 2, maxTotalBytes: 2 }, controller.signal)
  await assert.rejects(reader.read(-1n, 1), /outside/)
  await assert.rejects(reader.read(large + 1n, 2), /outside/)
  await assert.rejects(reader.read(0n, 3), /per-read/)
  const pending = reader.read(large, 2)
  assert.deepEqual(ranges, [[large, large + 2n]])
  await assert.rejects(reader.read(0n, 1), /Total read budget/)
  controller.abort()
  resolveSlice(new Uint8Array(2))
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(reader.read(0n, 1), { name: 'AbortError' })
  assert.equal(reader.bytesRequested, 2)
  await assert.rejects(createBoundedByteReader(5n, async () => Uint8Array.of(1),
    { maxReadBytes: 2, maxTotalBytes: 3 }).read(0n, 2), /short or oversized/)
})

test('AAC trim keeps exact decoded and presentation counts', () => {
  assert.deepEqual(aacTrimTimeline(2400n, 1024n, 1024n), {
    accessUnits: 4n, decodedFrames: 4096n, primingFrames: 1024n, paddingFrames: 672n,
    presentationStart: 1024n, presentationEnd: 3424n,
  })
  assert.equal(aacTrimTimeline(0n, 0n, 960n).accessUnits, 0n)
  assert.equal(aacTrimTimeline(960n, 960n, 960n).paddingFrames, 0n)
  assert.throws(() => aacTrimTimeline(1n, -1n, 960n), /nonnegative/)
  assert.throws(() => aacTrimTimeline(1n, 0n, 0n), /positive/)
})
