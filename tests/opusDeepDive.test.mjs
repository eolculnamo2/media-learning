import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { oggPageCrc, oggScanLimits, scanOggPages } from '../src/components/audio/oggModel.ts'
import { scanOggOpus } from '../src/components/audio/oggOpusModel.ts'
import { makeExampleOgg } from '../src/components/audio/opusExamples.ts'
import { readOpusHead, readOpusTags } from '../src/components/audio/opusHeaders.ts'
import { makeOpusPacket, opusConfiguration, readOpusMultistream, readOpusPacket, readOpusToc } from '../src/components/audio/opusPacket.ts'
import { opusGranuleTimeline, opusLossTrace, opusSeekPlan } from '../src/components/audio/opusTimeline.ts'

const bytes = (...values) => Uint8Array.of(...values)
const source = (data, signal) => createBoundedByteReader(
  BigInt(data.length), async (start, end) => data.subarray(Number(start), Number(end)), oggScanLimits, signal,
)

test('maps every TOC configuration with independent RFC 6716 table groups', () => {
  const groups = [
    [0, 4, 'SILK', 'narrowband', [480, 960, 1920, 2880]],
    [4, 4, 'SILK', 'medium-band', [480, 960, 1920, 2880]],
    [8, 4, 'SILK', 'wideband', [480, 960, 1920, 2880]],
    [12, 2, 'Hybrid', 'super-wideband', [480, 960]],
    [14, 2, 'Hybrid', 'fullband', [480, 960]],
    [16, 4, 'CELT', 'narrowband', [120, 240, 480, 960]],
    [20, 4, 'CELT', 'wideband', [120, 240, 480, 960]],
    [24, 4, 'CELT', 'super-wideband', [120, 240, 480, 960]],
    [28, 4, 'CELT', 'fullband', [120, 240, 480, 960]],
  ]
  for (const [start, count, mode, bandwidth, ticks] of groups) {
    for (let i = 0; i < count; i++) {
      const config = start + i
      assert.deepEqual(readOpusToc(8 * config + 7), { config, mode, bandwidth, frameTicks: ticks[i], stereo: true, code: 3 })
    }
  }
  assert.throws(() => readOpusToc(256), /one byte/)
  assert.throws(() => opusConfiguration(-1), /0–31/)
})

test('reads packet codes 0–3, zero-byte frames, CBR, VBR, extended lengths and padding', () => {
  const cases = [
    [bytes(0xf8), [0], 960, 1, false],
    [bytes(0xf9, 1, 2, 3, 4), [2, 2], 1920, 1, false],
    [bytes(0xfa, 1, 1, 2, 2), [1, 2], 1920, 2, true],
    [bytes(0xfb, 3, 1, 2, 3), [1, 1, 1], 2880, 2, false],
    [bytes(0xfb, 0xc3, 2, 1, 2, 1, 2, 2, 3, 3, 3, 128, 0), [1, 2, 3], 2880, 5, true],
  ]
  for (const [input, sizes, ticks, header, vbr] of cases) {
    const packet = readOpusPacket(input)
    assert.deepEqual(packet.frames.map(({ start, end }) => end - start), sizes)
    assert.equal(packet.durationTicks, ticks)
    assert.equal(packet.headerBytes, header)
    assert.equal(packet.vbr, vbr)
    assert.equal(packet.byteLength, input.length)
  }
  assert.equal(readOpusPacket(cases.at(-1)[0]).paddingIsZero, false)
  const maximumLength = Buffer.concat([bytes(0xfa, 255, 255), Buffer.alloc(1275), bytes(7)])
  assert.deepEqual(readOpusPacket(maximumLength).frames, [{ start: 3, end: 1278 }, { start: 1278, end: 1279 }])
  const padded = Buffer.concat([bytes(0xfb, 0x41, 255, 0), Buffer.alloc(254)])
  assert.deepEqual(readOpusPacket(padded).paddingLength, { start: 2, end: 4 })
  const built = makeOpusPacket(31, true, [252, 1, 1275], 255)
  assert.deepEqual([...built.subarray(0, 7)], [255, 195, 255, 1, 252, 0, 1])
})

test('enforces the packet duration cap and rejects malformed lengths', () => {
  assert.equal(readOpusPacket(bytes(0x83, 48)).durationTicks, 5760)
  assert.equal(readOpusPacket(bytes(0x19)).durationTicks, 5760)
  assert.throws(() => readOpusPacket(bytes(0x83, 49)), /120 ms/)
  assert.throws(() => readOpusPacket(bytes(0xfb, 0)), /one frame/)
  assert.throws(() => makeOpusPacket(31, false, Array(7).fill(1)), /120 ms/)
  for (const [input, pattern] of [
    [bytes(), /TOC/], [bytes(0xfb), /frame count byte/], [bytes(0xf9, 1), /sizes/],
    [bytes(0xfa), /Missing frame length/], [bytes(0xfa, 255), /Truncated two-byte/],
    [bytes(0xfa, 4, 1), /sizes/], [bytes(0xfb, 0x83, 1, 2), /sizes/],
    [bytes(0xfb, 0x41, 4, 0), /Padding exceeds/],
    [Buffer.concat([bytes(0xfb, 0x41, 255), Buffer.alloc(254)]), /Truncated padding/],
    [Buffer.concat([bytes(0xf8), Buffer.alloc(1276)]), /1,275/],
  ]) assert.throws(() => readOpusPacket(input), pattern)
})

test('uses a self-delimiting size for every parallel Opus stream except the last', () => {
  const result = readOpusMultistream(bytes(0xfa, 1, 2, 11, 12, 13, 0xf9, 14, 15), 2)
  assert.equal(result.durationTicks, 1920)
  assert.deepEqual(result.streams.map(({ offset, packet }) => [offset, packet.byteLength]), [[0, 6], [6, 3]])
  const padded = readOpusMultistream(bytes(0xfb, 0x42, 1, 1, 2, 3, 0, 0xf9, 4, 5), 2)
  assert.deepEqual(padded.streams.map(({ offset, packet }) => [offset, packet.byteLength]), [[0, 7], [7, 3]])
  assert.throws(() => readOpusMultistream(bytes(0xf8, 1, 2, 0xf9), 2), /same duration/)
  assert.throws(() => readOpusMultistream(bytes(0xf8, 1, 2), 2), /Missing TOC/)
})

test('parses OpusHead channel maps and bounds comment lengths', () => {
  const stereo = Buffer.from('4f707573486561640102380144ac000000ff00', 'hex')
  assert.deepEqual(readOpusHead(stereo), {
    version: 1, channels: 2, preSkip: 312, inputRate: 44100, gainQ8: -256, family: 0,
    mapping: { streams: 1, coupled: 1, output: [0, 1] },
  })
  const surround = Buffer.concat([stereo, bytes(4, 2, 0, 4, 1, 2, 3, 5)])
  surround[9] = 6
  surround[18] = 1
  assert.deepEqual(readOpusHead(surround).mapping, { streams: 4, coupled: 2, output: [0, 4, 1, 2, 3, 5] })
  assert.throws(() => readOpusHead(surround.subarray(0, -1)), /Truncated/)
  surround[26] = 6
  assert.throws(() => readOpusHead(surround), /Invalid/)
  surround[18] = 2
  assert.equal(readOpusHead(surround).mapping, null)
  stereo[8] = 16
  assert.throws(() => readOpusHead(stereo), /major/)
  const tags = Buffer.from('4f70757354616773030000006162630100000003000000413d3100', 'hex')
  assert.deepEqual(readOpusTags(tags), { vendor: 'abc', count: 1, comments: ['A=1'], trailingBytes: 1 })
  assert.throws(() => readOpusTags(tags.subarray(0, -3)), /Declared.*string/)
  tags.fill(255, 15, 19)
  assert.throws(() => readOpusTags(tags), /Declared.*count/)
})

function testPage(sequence, flags, laces, body, granule = -1n, serial = 1) {
  const page = Buffer.alloc(27 + laces.length + body.length)
  page.write('OggS')
  page[5] = flags
  page.writeBigInt64LE(granule, 6)
  page.writeUInt32LE(serial, 14)
  page.writeUInt32LE(sequence, 18)
  page[26] = laces.length
  page.set(laces, 27)
  page.set(body, 27 + laces.length)
  // Direct, bit-at-a-time CRC with the checksum field initially zero.
  let crc = 0
  for (const byte of page) {
    crc ^= byte << 24
    for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ ((crc & 0x80000000) ? 0x04c11db7 : 0)
  }
  page.writeUInt32LE(crc >>> 0, 22)
  return page
}

test('reconstructs a packet over three pages including a zero lace terminator and exact file ranges', async () => {
  const first = testPage(0, 2, [255], Buffer.alloc(255, 11))
  const middle = testPage(1, 1, [255], Buffer.alloc(255, 22))
  const last = testPage(2, 5, [0, 2], bytes(42, 43), 1920n)
  assert.equal(oggPageCrc(middle), middle.readUInt32LE(22))
  const result = await scanOggPages(source(Buffer.concat([first, middle, last])))
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.pages.map((page) => [page.granule, page.completedPackets]), [[-1n, []], [-1n, []], [1920n, [0, 1]]])
  assert.deepEqual(result.packets[0].fragments, [
    { pageIndex: 0, firstLace: 0, laceCount: 1, start: 28n, end: 283n },
    { pageIndex: 1, firstLace: 0, laceCount: 1, start: 311n, end: 566n },
    { pageIndex: 2, firstLace: 0, laceCount: 1, start: 595n, end: 595n },
  ])
  assert.deepEqual(result.packets[0].bytes, Uint8Array.from([...Buffer.alloc(255, 11), ...Buffer.alloc(255, 22)]))
  assert.deepEqual(result.packets[1].bytes, bytes(42, 43))
  assert.equal(result.bytesRequested, 597)
})

test('identifies Ogg truncation, continuation and sequence errors, unsupported serials and checksum corruption', async () => {
  const first = testPage(0, 2, [255], Buffer.alloc(255))
  const last = testPage(1, 5, [1], bytes(42), 960n)
  const badCrc = Buffer.from(last)
  badCrc[28] ^= 1
  const cases = [
    [first.subarray(0, 23), 'truncated', /header/],
    [first.subarray(0, 27), 'truncated', /lacing table/],
    [first.subarray(0, 28), 'truncated', /page body/],
    [first, 'truncated', /terminates/],
    [Buffer.concat([first, testPage(1, 4, [0], bytes())]), 'invalid', /continuation/],
    [Buffer.concat([first, testPage(2, 5, [0], bytes())]), 'invalid', /sequence/],
    [Buffer.concat([first, testPage(1, 5, [0], bytes(), 0n, 2)]), 'unsupported', /Multiplexed/],
    [Buffer.concat([first, badCrc]), 'invalid', /CRC mismatch/],
    [Buffer.concat([first, last, testPage(2, 2, [0], bytes(), 0n, 2)]), 'unsupported', /Chained/],
    [Buffer.concat([first, last, testPage(2, 0, [0], bytes())]), 'invalid', /same logical stream/],
  ]
  for (const [input, status, pattern] of cases) {
    const result = await scanOggPages(source(input))
    assert.equal(result.status, status)
    assert.match(result.message, pattern)
    if (pattern.source === 'CRC mismatch') {
      assert.equal(result.packets.length, 0)
      assert.notEqual(result.pages[1].calculatedCrc, result.pages[1].transmittedCrc)
    }
  }
})

test('limits file span, page and packet counts and rejects a read canceled in flight', async () => {
  function largePage(index) {
    return testPage(index, index === 0 ? 2 : 1, Array(255).fill(255), Buffer.alloc(65_025))
  }
  const large = await scanOggPages(source(Buffer.concat(Array.from({ length: 9 }, (_, index) => largePage(index)))))
  assert.equal(large.status, 'limit')
  assert.equal(large.pages.length, 8)
  assert.ok(large.bytesRequested <= oggScanLimits.maxTotalBytes)
  const manyPackets = await scanOggPages(source(Buffer.concat(Array.from({ length: 5 }, (_, index) => (
    testPage(index, index === 0 ? 2 : 0, Array(255).fill(0), bytes())
  )))))
  assert.equal(manyPackets.status, 'limit')
  assert.equal(manyPackets.packets.length, 1020)
  const manyPages = await scanOggPages(source(Buffer.concat(Array.from({ length: 130 }, (_, index) => (
    testPage(index, index === 0 ? 2 : 0, [1], bytes(1))
  )))))
  assert.equal(manyPages.pages.length, 128)
  assert.equal(manyPages.status, 'limit')
  const abort = new AbortController()
  let completeRead
  const reader = createBoundedByteReader(28n, () => new Promise((resolve) => { completeRead = resolve }), oggScanLimits, abort.signal)
  const pending = scanOggPages(reader)
  abort.abort()
  completeRead(new Uint8Array(27))
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(reader.bytesRequested, 27)
})

test('aligns the synthetic Ogg audio packet completion with first-and-final granule and trim', async () => {
  const result = await scanOggOpus(source(makeExampleOgg()))
  assert.equal(result.ogg.status, 'complete')
  assert.equal(result.detail, null)
  assert.deepEqual(result.audioPackets, [{ packetIndex: 2, durationTicks: 960 }, { packetIndex: 3, durationTicks: 960 }])
  assert.equal(result.timing.presentedTicks, 1440n)
  assert.equal(result.timing.endTrim, 168n)
  assert.equal(result.ogg.packets[2].endPageIndex, 3)
  assert.equal(result.ogg.packets[2].fragments[1].start, result.ogg.packets[2].fragments[1].end)
  const brokenFirstPage = makeExampleOgg()
  const offset = 47
  const tagsPage = brokenFirstPage.subarray(offset, offset + 44)
  tagsPage[6] = 1
  new DataView(tagsPage.buffer, tagsPage.byteOffset).setUint32(22, oggPageCrc(tagsPage), true)
  const badTagsGranule = await scanOggOpus(source(brokenFirstPage))
  assert.match(badTagsGranule.detail, /OpusTags.*granule zero/)
})

test('matches ffprobe boundaries on a real FFmpeg Ogg Opus fixture', async () => {
  const fixture = await readFile(new URL('./fixtures/opus-mono-48k.opus', import.meta.url))
  const result = await scanOggOpus(source(fixture))
  assert.equal(result.ogg.status, 'complete')
  assert.equal(result.detail, null)
  assert.equal(result.head.preSkip, 312)
  assert.equal(result.head.channels, 1)
  assert.equal(result.head.inputRate, 48000)
  assert.deepEqual(result.ogg.pages.map((page) => page.granule), [0n, 0n, 3912n])
  assert.deepEqual(result.ogg.packets.slice(2).map((p) => p.bytes.length), [102, 68, 61, 68, 52])
  assert.deepEqual(result.audioPackets.map((p) => p.durationTicks), [960, 960, 960, 960, 960])
  assert.equal(result.timing.presentedTicks, 3600n)
  assert.equal(result.timing.endTrim, 888n)
})

test('models page granules, nonzero starts and seek pre-roll in exact bigint ticks', () => {
  const duration = [960, 960, 960, 960, 960]
  const first = 9_007_199_254_740_993n
  const timeline = opusGranuleTimeline([
    { granule: first + 4800n, eos: false, packetTicks: duration },
    { granule: first + 8952n, eos: true, packetTicks: duration },
  ], 312n)
  assert.equal(timeline.presentedTicks, 8640n)
  assert.equal(timeline.endTrim, 648n)
  assert.equal(timeline.initialPcmPosition, first)
  assert.equal(timeline.endPcmPosition, first + 8640n)
  assert.deepEqual(opusSeekPlan(timeline, first + 5200n), {
    packetIndex: 1, decodeStart: first + 960n, targetGranule: first + 5512n, discardTicks: 4552n, useStreamStart: false,
  })
  assert.deepEqual(opusSeekPlan(timeline, first + 100n), {
    packetIndex: 0, decodeStart: first, targetGranule: first + 412n, discardTicks: 412n, useStreamStart: true,
  })
  assert.throws(() => opusSeekPlan(timeline, first + 8640n), /inside/)
})

test('rejects impossible granules and marks trimming that goes farther than advised', () => {
  const page = (granule, eos) => ({ granule, eos, packetTicks: [960, 960] })
  assert.throws(() => opusGranuleTimeline([page(1919n, false)], 0n), /First audio/)
  assert.throws(() => opusGranuleTimeline([page(311n, true)], 312n), /below pre-skip/)
  assert.throws(() => opusGranuleTimeline([page(1920n, false), page(3841n, true)], 0n), /disagrees/)
  assert.throws(() => opusGranuleTimeline([page(1920n, false), page(3839n, false)], 0n), /disagrees/)
  assert.throws(() => opusGranuleTimeline([page(1920n, false), page(1920n, true)], 1921n), /inside.*pre-skip/)
  assert.equal(opusGranuleTimeline([page(500n, true)], 312n).trimsPastFinalPacket, true)
  assert.equal(opusGranuleTimeline([page(2400n, true)], 312n).initialGranule, 480n)
})

test('illustrates deadline-dependent FEC, burst concealment and DTX numbering', () => {
  assert.deepEqual(opusLossTrace(['received', 'lost', 'lost', 'received'], true, 1).map((slot) => slot.recovery), ['Original', 'PLC', 'FEC', 'Original'])
  assert.equal(opusLossTrace(['lost', 'received'], true, 0)[0].recovery, 'PLC')
  assert.equal(opusLossTrace(['lost', 'received'], false, 1)[0].recovery, 'PLC')
  const trace = opusLossTrace(['received', 'dtx', 'dtx', 'received', 'lost', 'received'], true, 1)
  assert.deepEqual(trace.map((slot) => slot.sequence), [1000, null, null, 1001, 1002, 1003])
  assert.deepEqual(trace.map((slot) => slot.timestamp), [0, 960, 1920, 2880, 3840, 4800])
  assert.equal(trace[4].recoveredFrom, 5)
})
