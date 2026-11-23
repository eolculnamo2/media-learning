import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { mp4Hex, readMp4BoxHeader, readMp4Payload } from '../src/components/audio/mp4BoxReader.ts'
import { mp4LocalLimits, mp4PreviewLimits, previewMp4Sample, scanLocalMp4 } from '../src/components/audio/mp4LocalModel.ts'

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url)
const uint = (value, length = 4) => {
  const data = Buffer.alloc(8)
  data.writeBigUInt64BE(BigInt.asUintN(64, BigInt(value)), 0)
  return data.subarray(8 - length)
}

function fields(...values) {
  return Buffer.concat(values.map((value) => Buffer.isBuffer(value) ? value : uint(value)))
}

const type = (name) => Buffer.from(name, 'latin1')
const box = (name, ...parts) => fields(8 + parts.reduce((n, part) => n + part.length, 0), type(name), ...parts)
const full = (name, version, ...parts) => box(name, uint(version * 0x1000000), fields(...parts))
const entries = (name, ...rows) => full(name, 0, rows.length, ...rows)
const clock = (name, timescale, duration, version = 0) => full(name, version,
  Buffer.alloc(version ? 16 : 8), timescale, uint(duration, version ? 8 : 4), Buffer.alloc(name === 'mvhd' ? 80 : 4))

function trackHeader(id, duration, version) {
  return full('tkhd', version, Buffer.alloc(version ? 16 : 8), id, 0,
    uint(duration, version ? 8 : 4), Buffer.alloc(60))
}

function localReader(data, limits = mp4LocalLimits, signal, log = []) {
  return createBoundedByteReader(BigInt(data.length), async (start, end) => {
    log.push([start, end])
    return data.subarray(Number(start), Number(end))
  }, limits, signal)
}

function audioEntry(format = 'mp4a', version = 0, extra = Buffer.alloc(0)) {
  return box(format, Buffer.alloc(6), uint(1, 2), uint(version, 2), Buffer.alloc(6),
    uint(2, 2), uint(16, 2), uint(0), uint(48000 * 65536), extra)
}

function flatMovie(chunkOffset, {
  stsz = full('stsz', 0, 3, 3), sampleCount = 3, duration = 300, timescale = 48000, version = 0, co64 = false,
  reference = box('url ', uint(1)), description = audioEntry(), extras = [], edits = Buffer.alloc(0), handler = 'soun',
} = {}) {
  const videoOrAudio = full('hdlr', 0, 0, type(handler), Buffer.alloc(13))
  const stbl = box('stbl', entries('stsd', description), stsz,
    entries(co64 ? 'co64' : 'stco', uint(chunkOffset, co64 ? 8 : 4)),
    entries('stsc', fields(1, sampleCount, 1)), entries('stts', fields(sampleCount, 100)), ...extras)
  const minf = box('minf', full('smhd', 0, 0), box('dinf', entries('dref', reference)), stbl)
  const mdia = box('mdia', clock('mdhd', timescale, duration, version), videoOrAudio, minf)
  return box('moov', clock('mvhd', timescale, duration, version), box('trak', trackHeader(1, duration, version), edits, mdia))
}

function flatFile(options, data = Buffer.alloc(64, 0xaa)) {
  const moov = flatMovie(0n, options)
  return fields(flatMovie(BigInt(moov.length + 8), options), box('mdat', data))
}

function audioTracks(result) {
  assert.equal(result.issue, undefined)
  return result.tracks.filter(({ handler }) => handler === 'soun')
}

test('real AAC MP4 matches independent packet ranges and separates media ticks from the edit', async () => {
  const data = await readFile(fixture('mp4-aac-48k.m4a'))
  const usedReads = []
  const scan = await scanLocalMp4(localReader(data, mp4LocalLimits, undefined, usedReads))
  const [track] = audioTracks(scan)
  assert.equal(track.issue, undefined)
  assert.deepEqual(scan.brands, { major: 'M4A ', minor: 512, compatible: ['M4A ', 'isom', 'iso2'] })
  assert.deepEqual(scan.movie, { timescale: 48000, duration: 3840n, version: 0 })
  assert.deepEqual(track.media, { timescale: 48000, duration: 5120n, version: 0 })
  assert.equal(track.index.sampleCount, 5)
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => {
    const { byteRange, dts, pts, size } = track.index.sample(i + 1)
    return [byteRange.start, size, dts - 1024n, pts - 1024n]
  }), [[819n, 143n, -1024n, -1024n], [962n, 62n, 0n, 0n], [1024n, 93n, 1024n, 1024n], [1117n, 111n, 2048n, 2048n], [1228n, 138n, 3072n, 3072n]])
  assert.deepEqual(track.index.sample(1).presentation, [])
  assert.deepEqual(track.index.sample(5).presentation.map(({ start, end }) => [start.numerator, end.numerator]), [[3072n, 3840n]])
  assert.equal(track.descriptions[0].config.hex, '11 88 56 e5 00')
  assert.ok(track.descriptions[0].config.fields.includes('AAC-LC · core object type 2'))
  assert.deepEqual(scan.mdatPayloads, [{ start: 819n, end: 1366n }])
  assert.ok(usedReads.every(([, end]) => end <= 819n))
  assert.ok(scan.bytesRequested < 512)
  const preview = await previewMp4Sample(localReader(data, mp4PreviewLimits), track.index.sample(1))
  assert.equal(preview.end, 883n)
  assert.equal(preview.bytes.length, 64)
  assert.deepEqual(preview.bytes, data.subarray(819, 883))
})

test('real interleaved video, AAC and Opus tracks expose independent audio configuration and clocks', async () => {
  const data = await readFile(fixture('mp4-multitrack.mp4'))
  const scan = await scanLocalMp4(localReader(data))
  const [aac, opus] = audioTracks(scan)
  assert.deepEqual(scan.tracks.map(({ header, handler }) => [header.id, handler]), [[1, 'vide'], [2, 'soun'], [3, 'soun']])
  assert.equal(scan.tracks[0].index, undefined)
  assert.deepEqual([aac.media.timescale, opus.media.timescale], [44100, 48000])
  assert.deepEqual([aac.index.sampleCount, opus.index.sampleCount], [5, 6])
  assert.equal(aac.descriptions[0].config.hex, '12 08 56 e5 00')
  assert.ok(opus.descriptions[0].config.fields.includes('Pre-skip 312 samples at 48,000 Hz'))
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => aac.index.sample(i + 1).byteRange.start), [2092n, 2357n, 2462n, 2632n, 2841n])
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => opus.index.sample(i + 1).byteRange.start), [2239n, 2414n, 2565n, 2792n, 2974n, 3046n])
  assert.equal(opus.index.sample(2).dts - 312n, 648n)
  assert.equal(opus.index.sample(6).size, 50n)
  const noAudio = await scanLocalMp4(localReader(flatFile({ handler: 'vide' })))
  assert.deepEqual(audioTracks(noAudio), [])
  assert.equal(noAudio.tracks[0].handler, 'vide')
})

test('header reader understands 32-bit, largesize, UUID and zero-to-EOF boxes', async () => {
  const uuid = type('0123456789abcdef')
  const data = fields(box('free'), 1, type('uuid'), uint(34, 8), uuid, Buffer.from([1, 2]), 0, type('mdat'), Buffer.from([3]))
  const reader = localReader(data)
  const first = await readMp4BoxHeader(reader, 0n, reader.byteLength)
  assert.deepEqual([first.type, first.start, first.payloadStart, first.end, first.sizeEncoding], ['free', 0n, 8n, 8n, '32-bit'])
  const second = await readMp4BoxHeader(reader, first.end, reader.byteLength)
  assert.deepEqual([second.type, second.start, second.payloadStart, second.end, second.sizeEncoding, second.userType],
    ['uuid', 8n, 40n, 42n, '64-bit', '30313233343536373839616263646566'])
  assert.equal((await readMp4Payload(reader, second, 1, 1)).getUint8(0), 2)
  await assert.rejects(readMp4Payload(reader, second, 2, 1), /payload is too short/)
  const eof = await readMp4BoxHeader(reader, second.end, reader.byteLength)
  assert.deepEqual([eof.start, eof.payloadStart, eof.end, eof.sizeEncoding], [42n, 50n, 51n, 'to EOF'])
  await assert.rejects(readMp4BoxHeader(reader, second.end, reader.byteLength - 1n), /exceeds its parent/)
  await assert.rejects(readMp4BoxHeader(reader, first.end, 26n), /Incomplete uuid header/)
})

test('flat tables parse stsz common sizes and all stz2 field widths including odd nibble counts', async () => {
  const common = (await scanLocalMp4(localReader(flatFile()))).tracks[0]
  assert.deepEqual(common.tables.sizes, { kind: 'stsz', count: 3, commonSize: 3 })
  assert.equal(common.index.sample(3).relativeOffset, 6n)
  for (const [width, values, packed] of [
    [4, [2, 5, 7], Buffer.from([0x25, 0x70])],
    [8, [2, 5, 7], Buffer.from([2, 5, 7])],
    [16, [260, 400, 510], fields(uint(260, 2), uint(400, 2), uint(510, 2))],
  ]) {
    const data = flatFile({ stsz: full('stz2', 0, width, 3, packed) }, Buffer.alloc(2000))
    const [track] = audioTracks(await scanLocalMp4(localReader(data)))
    assert.equal(track.issue, undefined)
    assert.equal(track.tables.sizes.fieldSize, width)
    assert.deepEqual([...track.tables.sizes.sizes], values)
    assert.equal(track.index.sample(3).relativeOffset, BigInt(values[0] + values[1]))
  }
})

test('sparse co64, v1 clocks and elst preserve offsets above 2^53 and signed composition offsets', async () => {
  const offset = (1n << 53n) + 19n
  const movieDuration = (1n << 40n) + 5n
  const moov = flatMovie(offset, {
    co64: true, version: 1, duration: movieDuration,
    extras: [full('ctts', 1, 1, 3, -12), entries('stss', uint(2))],
    edits: box('edts', full('elst', 1, 2, uint(movieDuration, 8), uint(-1, 8), 65536, uint(200, 8), uint(0, 8), 65536)),
  })
  const dataHeader = fields(1, type('mdat'), uint(offset + 9n - BigInt(moov.length), 8))
  const prefix = fields(moov, dataHeader)
  const requested = []
  const readSparse = async (start, end) => {
    requested.push([start, end])
    if (end <= BigInt(prefix.length)) return prefix.subarray(Number(start), Number(end))
    assert.ok(start >= offset && end <= offset + 9n)
    return Buffer.alloc(Number(end - start), 0xa9)
  }
  const byteLength = offset + 9n
  const scan = await scanLocalMp4(createBoundedByteReader(byteLength, readSparse, mp4LocalLimits))
  const [track] = audioTracks(scan)
  assert.equal(track.issue, undefined)
  assert.equal(scan.movie.duration, movieDuration)
  assert.equal(track.header.duration, movieDuration)
  assert.equal(track.media.duration, movieDuration)
  assert.equal(track.tables.edits.entries[0].mediaTime, -1n)
  assert.equal(track.tables.chunkOffsets.kind, 'co64')
  assert.ok(requested.every(([, end]) => end <= BigInt(prefix.length)))
  const sample = track.index.sample(2)
  assert.deepEqual(sample.byteRange, { start: offset + 3n, end: offset + 6n })
  assert.deepEqual([sample.dts, sample.pts, sample.isSync], [100n, 88n, true])
  assert.equal(sample.presentation[0].start.numerator, movieDuration + 88n)
  const bytes = await previewMp4Sample(createBoundedByteReader(byteLength, readSparse, mp4PreviewLimits), sample)
  assert.equal(mp4Hex(bytes.bytes), 'a9 a9 a9')
})

test('malformed boxes and table counts are rejected within their parent or declared payload', async () => {
  assert.match((await scanLocalMp4(localReader(fields(16, type('moov'))))).issue.message, /beyond the file/)
  assert.match((await scanLocalMp4(localReader(fields(4, type('moov'))))).issue.message, /smaller than its header/)
  assert.match((await scanLocalMp4(localReader(fields(box('moov', fields(32, type('trak'))), box('free', Buffer.alloc(64)))))).issue.message, /exceeds its parent/)
  const sizes = full('stsz', 0, 0, 100, 144)
  const [badCount] = audioTracks(await scanLocalMp4(localReader(flatFile({ stsz: sizes }))))
  assert.match(badCount.issue.message, /stsz entry count and payload length disagree/)
  const [badCoverage] = audioTracks(await scanLocalMp4(localReader(flatFile({ stsz: full('stsz', 0, 3, 2) }))))
  assert.match(badCoverage.issue.message, /stsc covers more samples/)
  const [badLocation] = audioTracks(await scanLocalMp4(localReader(flatFile({}, Buffer.alloc(8)))))
  assert.match(badLocation.issue.message, /outside an mdat payload/)
  const badAfterHeader = fields(1, type('moov'), Buffer.alloc(4))
  assert.match((await scanLocalMp4(localReader(badAfterHeader))).issue.message, /Incomplete moov header/)
})

test('box, depth, table, byte and preview limits are enforced before overreading', async () => {
  const manyBoxes = Buffer.concat(Array.from({ length: mp4LocalLimits.maxBoxes + 1 }, () => box('free')))
  const scan = await scanLocalMp4(localReader(manyBoxes))
  assert.deepEqual([scan.issue.status, scan.boxes.length, scan.bytesRequested], ['limit', 512, 4096])
  let deep = box('free')
  for (let level = 0; level <= mp4LocalLimits.maxDepth; level++) deep = box('moov', deep)
  assert.equal((await scanLocalMp4(localReader(deep))).issue.status, 'limit')
  const overLimit = full('stsz', 0, 0, 65537, Buffer.alloc(65537 * 4))
  const [track] = audioTracks(await scanLocalMp4(localReader(flatFile({ stsz: overLimit }))))
  assert.equal(track.issue.status, 'limit')
  const data = await readFile(fixture('mp4-aac-48k.m4a'))
  const limited = await scanLocalMp4(localReader(data, { maxReadBytes: 16, maxTotalBytes: 24 }))
  assert.deepEqual([limited.issue.status, limited.bytesRequested], ['limit', 24])
  const [aac] = audioTracks(await scanLocalMp4(localReader(data)))
  const previewReader = localReader(data, mp4PreviewLimits)
  for (let i = 0; i < 64; i++) await previewMp4Sample(previewReader, aac.index.sample(1))
  await assert.rejects(previewMp4Sample(previewReader, aac.index.sample(1)), /Total read budget exhausted/)
  assert.equal(previewReader.bytesRequested, 4096)
})

test('fragment, external, protected, QuickTime and unsupported edit cases are explicit', async () => {
  const fragment = await scanLocalMp4(localReader(box('moof')))
  assert.equal(fragment.issue.status, 'unsupported')
  assert.match(fragment.notices[0], /fragmented samples/)
  const compressed = await scanLocalMp4(localReader(box('moov', box('cmov'))))
  assert.equal(compressed.issue.status, 'unsupported')
  for (const [option, match] of [
    [{ reference: box('url ', uint(0), type('outside.m4a\0')) }, /external/],
    [{ description: audioEntry('enca', 0, box('sinf')) }, /protected/],
  ]) {
    const data = flatFile(option)
    const [track] = audioTracks(await scanLocalMp4(localReader(data)))
    const reader = localReader(data, mp4PreviewLimits)
    await assert.rejects(previewMp4Sample(reader, track.index.sample(1)), match)
    assert.equal(reader.bytesRequested, 0)
  }
  const [quickTime] = audioTracks(await scanLocalMp4(localReader(flatFile({ description: audioEntry('mp4a', 1) }))))
  assert.match(quickTime.descriptions[0].notices[0], /Unsupported QuickTime/)
  const [badRate] = audioTracks(await scanLocalMp4(localReader(flatFile({ edits: box('edts', full('elst', 0, 1, 200, 0, 0)) }))))
  assert.equal(badRate.issue.status, 'unsupported')
  const [badWidth] = audioTracks(await scanLocalMp4(localReader(flatFile({ stsz: full('stz2', 0, 3, 3, uint(0)) }))))
  assert.equal(badWidth.issue.status, 'unsupported')
})

test('abort during a metadata header or preview discards the in-flight read', async () => {
  const data = flatFile()
  const [track] = audioTracks(await scanLocalMp4(localReader(data)))
  for (const read of [(reader) => scanLocalMp4(reader), (reader) => previewMp4Sample(reader, track.index.sample(1))]) {
    const abort = new AbortController()
    let finish
    const reader = createBoundedByteReader(BigInt(data.length), (start, end) => new Promise((resolve) => {
      finish = () => resolve(data.subarray(Number(start), Number(end)))
    }), mp4LocalLimits, abort.signal)
    const pending = read(reader)
    abort.abort()
    finish()
    await assert.rejects(pending, { name: 'AbortError' })
  }
})
