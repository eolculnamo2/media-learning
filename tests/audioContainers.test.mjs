import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { audioContainerAnatomies, locateAnatomyRegions } from '../src/components/audio/containerAnatomyModel.ts'
import { oggPageCrc, oggScanLimits } from '../src/components/audio/oggModel.ts'
import { scanOggOpus } from '../src/components/audio/oggOpusModel.ts'
import { makeExampleOgg } from '../src/components/audio/opusExamples.ts'
import { makeWaveExample } from '../src/components/audio/waveExample.ts'
import { scanWave, waveScanLimits } from '../src/components/audio/waveModel.ts'

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url))
const write = (input, offset, value, width = 32) => {
  new DataView(input.buffer, input.byteOffset, input.byteLength)[`setUint${width}`](offset, value, true)
  return input
}
const source = (input, limits = waveScanLimits) => createBoundedByteReader(
  BigInt(input.length), async (start, end) => input.subarray(Number(start), Number(end)), limits,
)

function chunk(id, payload, storedSize = payload.length) {
  const header = Buffer.alloc(8)
  header.write(id)
  header.writeUInt32LE(storedSize, 4)
  return Buffer.concat([header, payload, Buffer.alloc(payload.length % 2)])
}

function riff(...chunks) {
  const header = Buffer.alloc(12)
  header.write('RIFF')
  header.write('WAVE', 8)
  const bytes = Buffer.concat([header, ...chunks])
  bytes.writeUInt32LE(bytes.length - 8, 4)
  return bytes
}

const pcmFormat = () => makeWaveExample().subarray(20, 36)

test('enumerates contiguous modeled byte ranges for all 13 formats', () => {
  assert.deepEqual(audioContainerAnatomies.map(({ id }) => id), [
    'pcm', 'riff', 'rf64', 'aiff', 'adts', 'loas', 'mp3', 'ogg', 'flac', 'mp4', 'fmp4', 'ts', 'matroska',
  ])
  const totals = [16, 80, 104, 78, 100, 43, 417, 327, 162, 1056, 392, 564, 296]
  audioContainerAnatomies.forEach(({ regions, timing, seek, sources }, index) => {
    let next = 0
    for (const region of locateAnatomyRegions(regions)) {
      assert.equal(region.start, next)
      assert.ok(region.end > region.start && region.detail.length)
      next = region.end
    }
    assert.equal(next, totals[index])
    assert.ok(timing.length && seek.length && sources.length)
  })
})

test('scans RIFF chunk headers and skips odd payloads and their pads without reading their bytes', async () => {
  const bytes = makeWaveExample()
  const requests = []
  const reader = createBoundedByteReader(80n, async (start, end) => {
    requests.push([start, end])
    return bytes.subarray(Number(start), Number(end))
  }, waveScanLimits)
  const result = await scanWave(reader)
  assert.equal(result.status, 'complete')
  assert.equal(result.end, 80n)
  assert.deepEqual(result.chunks.map(({ id, start, payloadStart, payloadEnd, next }) => [id, start, payloadStart, payloadEnd, next]), [
    ['fmt ', 12n, 20n, 36n, 36n], ['JUNK', 36n, 44n, 47n, 48n], ['data', 48n, 56n, 80n, 80n],
  ])
  assert.deepEqual(requests, [[0n, 12n], [12n, 20n], [20n, 36n], [36n, 44n], [48n, 56n]])
  assert.deepEqual(result.duration, { numerator: 1n, denominator: 8000n })
  assert.equal(result.frameCount, 6n)
  assert.equal(result.format.averageBytesPerSecond, 192_000)
  assert.equal(result.format.blockAlign, 4)
})

test('parses real RIFF WAVE_FORMAT_EXTENSIBLE PCM and its ordered mask', async () => {
  const bytes = await fixture('wave-extensible-51.wav')
  const result = await scanWave(source(bytes))
  assert.equal(result.status, 'complete')
  assert.equal(result.bytesRequested, 68)
  assert.equal(result.format.tag, 0xfffe)
  assert.equal(result.format.encoding, 'integer PCM')
  assert.equal(result.format.subFormat, '00000001-0000-0010-8000-00aa00389b71')
  assert.equal(result.format.validBits, 24)
  assert.equal(result.format.channelMask, 0x3f)
  assert.deepEqual(result.format.roles, ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'])
  assert.equal(result.data.size, 5184n)
  assert.equal(result.frameCount, 288n)
  assert.deepEqual(result.duration, { numerator: 3n, denominator: 500n })

  const narrower = await scanWave(source(write(Buffer.from(bytes), 38, 20, 16)))
  assert.equal(narrower.frameCount, 288n)
  assert.equal(narrower.format.validBits, 20)
  assert.equal(narrower.format.bitsPerSample, 24)
  const unsupportedGuid = await scanWave(source(write(Buffer.from(bytes), 52, 1)))
  assert.equal(unsupportedGuid.status, 'unsupported')
  const reservedMask = await scanWave(source(write(Buffer.from(bytes), 40, 0x80000000)))
  assert.match(reservedMask.warnings[0], /outside the named/)
})

test('uses RF64 ds64 values and keeps a real odd data chunk pad out of the frame count', async () => {
  const bytes = await fixture('wave-rf64-mono.wav')
  const result = await scanWave(source(bytes))
  assert.equal(result.status, 'complete')
  assert.equal(result.kind, 'RF64')
  assert.deepEqual(result.ds64, { riffSize: 82n, dataSize: 9n, sampleCount: 9n, entries: [], tableLength: 0 })
  assert.deepEqual([result.data.payloadStart, result.data.payloadEnd, result.data.next, result.data.sizeSource], [80n, 89n, 90n, 'ds64 dataSize'])
  assert.equal(result.bytesRequested, 80)
  assert.equal(result.frameCount, 9n)
  assert.deepEqual(result.duration, { numerator: 9n, denominator: 8000n })
  const missingPad = await scanWave(source(bytes.subarray(0, -1)))
  assert.equal(missingPad.status, 'truncated')
  assert.match(missingPad.message, /data chunk or its pad/)
})

test('checks IEEE float and fact separately from derived geometry', async () => {
  const format = Buffer.from(pcmFormat())
  format.writeUInt16LE(3, 0)
  format.writeUInt16LE(32, 14)
  format.writeUInt16LE(8, 12)
  format.writeUInt32LE(384_000, 8)
  const data = chunk('data', Buffer.alloc(40))
  const result = await scanWave(source(riff(chunk('fmt ', format), chunk('fact', Buffer.from([7, 0, 0, 0])), data)))
  assert.equal(result.status, 'complete')
  assert.equal(result.format.encoding, 'IEEE float')
  assert.deepEqual(result.fact, { stored: 7, samples: 7n })
  assert.equal(result.frameCount, 5n)
  assert.match(result.warnings[0], /fact sample count differs/)
  const noFact = await scanWave(source(riff(chunk('fmt ', format), data)))
  assert.match(noFact.warnings[0], /missing fact/)
  const extensible = Buffer.concat([format, Buffer.from('16002000030000000300000000001000800000aa00389b71', 'hex')])
  extensible.writeUInt16LE(0xfffe, 0)
  const extension = await scanWave(source(riff(chunk('fmt ', extensible), data)))
  assert.equal(extension.format.encoding, 'IEEE float')
  assert.equal(extension.format.validBits, 32)
  assert.equal(extension.frameCount, 5n)
})

test('classifies malformed RIFF bounds, unsupported mappings and incomplete PCM frames', async () => {
  const valid = makeWaveExample()
  const cases = [
    [valid.subarray(0, 10), 'truncated', /form header/],
    [valid.subarray(0, 38), 'truncated', /Incomplete chunk header/],
    [valid.subarray(0, 78), 'truncated', /physical file end/],
    [write(makeWaveExample(), 4, 71), 'invalid', /declared form end/],
    [write(makeWaveExample(), 52, 25), 'invalid', /declared form end/],
    [riff(chunk('fmt ', pcmFormat()), chunk('data', Buffer.alloc(3))), 'invalid', /partial sample frame/],
    [riff(chunk('LIST', Buffer.from('wavl'))), 'unsupported', /LIST\/wavl/],
    [riff(chunk('data', Buffer.alloc(4))), 'invalid', /fmt chunk must precede/],
    [write(makeWaveExample(), 32, 2, 16), 'invalid', /block alignment/],
    [write(makeWaveExample(), 28, 666), 'invalid', /average byte rate/],
    [write(makeWaveExample(), 20, 0xfffe, 16), 'invalid', /22-byte extension/],
    [write(makeWaveExample(), 20, 0x0011, 16), 'unsupported', /supported PCM and IEEE float/],
    [riff(chunk('fmt ', pcmFormat()), chunk('fact', Buffer.alloc(3))), 'invalid', /fact is too short/],
  ]
  for (const [input, status, reason] of cases) {
    const result = await scanWave(source(input))
    assert.equal(result.status, status)
    assert.match(result.message, reason)
  }
})

test('skips a sparse RF64 chunk above 4 GiB with exact offsets and resolves fact', async () => {
  const largeSize = (1n << 32n) + 3n
  const table = Buffer.alloc(40)
  table.writeUInt32LE(1, 24)
  table.write('JUNK', 28)
  table.writeBigUInt64LE(largeSize, 32)
  const head = Buffer.from('52463634ffffffff57415645', 'hex')
  const prefix = Buffer.concat([head, chunk('ds64', table), chunk('JUNK', Buffer.alloc(0), 0xffffffff)])
  const data = chunk('data', Buffer.alloc(24), 0xffffffff)
  const tail = Buffer.concat([chunk('fmt ', pcmFormat()), chunk('fact', Buffer.from('ffffffff', 'hex')), data])
  const tailStart = BigInt(prefix.length) + largeSize + 1n
  const length = tailStart + BigInt(tail.length)
  prefix.writeBigUInt64LE(length - 8n, 20)
  prefix.writeBigUInt64LE(24n, 28)
  prefix.writeBigUInt64LE(6n, 36)
  const requests = []
  const reader = createBoundedByteReader(length, async (start, end) => {
    requests.push([start, end])
    if (start < BigInt(prefix.length)) return prefix.subarray(Number(start), Number(end))
    assert.ok(start >= tailStart)
    return tail.subarray(Number(start - tailStart), Number(end - tailStart))
  }, waveScanLimits)
  const result = await scanWave(reader)
  assert.equal(result.status, 'complete')
  assert.equal(result.end, length)
  assert.equal(result.frameCount, 6n)
  assert.deepEqual(result.fact, { stored: 0xffffffff, samples: 6n })
  assert.deepEqual(result.ds64.entries, [{ id: 'JUNK', size: largeSize, used: true }])
  assert.equal(result.chunks[1].next, tailStart)
  assert.equal(result.chunks[1].sizeSource, 'ds64 table')
  assert.equal(requests.at(-1)[1], result.data.payloadStart)
})

test('bounds ds64 tables, chunk count, deep metadata access and cancellation', async () => {
  const rf64 = await fixture('wave-rf64-mono.wav')
  const malformed = await scanWave(source(write(Buffer.from(rf64), 44, 1)))
  assert.equal(malformed.status, 'invalid')
  assert.match(malformed.message, /ds64 table exceeds/)
  const header = Buffer.from('52463634ffffffff57415645', 'hex')
  const wideTable = Buffer.alloc(28 + 33 * 12)
  wideTable.writeUInt32LE(33, 24)
  wideTable.writeBigUInt64LE(BigInt(header.length + wideTable.length), 0)
  const large = await scanWave(source(Buffer.concat([header, chunk('ds64', wideTable)])))
  assert.equal(large.status, 'limit')
  assert.equal(large.bytesRequested, 48)

  const manyChunks = await scanWave(source(riff(...Array.from({ length: 129 }, () => chunk('JUNK', Buffer.alloc(0))))))
  assert.equal(manyChunks.status, 'limit')
  assert.equal(manyChunks.chunks.length, 128)
  assert.equal(manyChunks.bytesRequested, 1036)

  const table = Buffer.alloc(40)
  const huge = waveScanLimits.maxMetadataOffset
  table.writeBigUInt64LE(huge + 72n)
  table.writeUInt32LE(1, 24)
  table.write('JUNK', 28)
  table.writeBigUInt64LE(huge, 32)
  const prefix = Buffer.concat([header, chunk('ds64', table), chunk('JUNK', Buffer.alloc(0), 0xffffffff)])
  const result = await scanWave(createBoundedByteReader(huge + 80n, async (start, end) => (
    prefix.subarray(Number(start), Number(end))
  ), waveScanLimits))
  assert.equal(result.status, 'limit')
  assert.match(result.message, /metadata offset/)
  assert.equal(result.bytesRequested, prefix.length)

  const abort = new AbortController()
  let release
  const pending = scanWave(createBoundedByteReader(80n, () => new Promise((resolve) => {
    release = resolve
  }), waveScanLimits, abort.signal))
  abort.abort()
  release(makeWaveExample().slice(0, 12))
  await assert.rejects(pending, { name: 'AbortError' })
})

test('uses the shared Ogg Opus scan for a real fixture and stops at corrupted page bytes', async () => {
  const bytes = await fixture('opus-mono-48k.opus')
  const scan = (data) => scanOggOpus(source(data, oggScanLimits))
  const real = await scan(bytes)
  assert.equal(real.ogg.status, 'complete')
  assert.equal(real.ogg.bytesRequested, 504)
  assert.deepEqual(real.ogg.pages.map((page) => [page.sequence, page.granule]), [[0, 0n], [1, 0n], [2, 3912n]])
  assert.ok(real.ogg.pages.every((page) => page.calculatedCrc === page.transmittedCrc))
  assert.equal(real.timing.presentedTicks, 3600n)

  const changed = Buffer.from(bytes)
  changed[changed.length - 1] ^= 1
  const corrupt = await scan(changed)
  assert.equal(corrupt.ogg.status, 'invalid')
  assert.match(corrupt.ogg.message, /CRC mismatch/)
  assert.notEqual(corrupt.ogg.pages[2].calculatedCrc, corrupt.ogg.pages[2].transmittedCrc)
  assert.equal(corrupt.ogg.packets.length, 2)

  const synthetic = makeExampleOgg()
  const crossing = await scan(synthetic)
  assert.deepEqual(crossing.ogg.packets[2].fragments.map(({ start, end }) => [start, end]), [[119n, 374n], [403n, 403n]])
  const truncated = await scan(synthetic.slice(0, 374))
  assert.equal(truncated.ogg.status, 'truncated')
  assert.equal(truncated.ogg.partialFragments.length, 1)
  assert.equal(truncated.ogg.packets.length, 2)
  const badContinuation = synthetic.slice()
  badContinuation[379] &= ~1
  const flags = await scan(badContinuation)
  assert.equal(flags.ogg.status, 'invalid')
  assert.match(flags.ogg.message, /continuation flag/)
})

test('derives timing for a CRC-verified prefix without treating a corrupted EOS as validated trim', async () => {
  const synthetic = Buffer.from(makeExampleOgg())
  const firstAudioHeader = Buffer.from(synthetic.subarray(91, 118))
  firstAudioHeader.writeBigInt64LE(960n, 6)
  firstAudioHeader[26] = 2
  const firstAudio = Buffer.concat([firstAudioHeader, Buffer.from([255, 0]), synthetic.subarray(119, 374)])
  firstAudio.writeUInt32LE(oggPageCrc(firstAudio), 22)
  const finalHeader = Buffer.from(synthetic.subarray(374, 401))
  finalHeader[5] = 4
  finalHeader[26] = 1
  const finalAudio = Buffer.concat([finalHeader, Buffer.from([41]), synthetic.subarray(403)])
  finalAudio.writeUInt32LE(oggPageCrc(finalAudio), 22)
  const scan = () => scanOggOpus(source(Buffer.concat([synthetic.subarray(0, 91), firstAudio, finalAudio]), oggScanLimits))
  const verified = await scan()
  assert.equal(verified.timingHasEos, true)
  assert.equal(verified.timing.endTrim, 168n)
  finalAudio[28] ^= 1
  const corrupt = await scan()
  assert.equal(corrupt.timing.presentedTicks, 648n)
  assert.equal(corrupt.timingHasEos, false)
  assert.match(corrupt.ogg.message, /CRC mismatch/)
})
