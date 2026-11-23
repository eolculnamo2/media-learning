import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMp4SampleIndex } from '../src/components/audio/mp4SampleTable.ts'
import { mp4SampleExamples } from '../src/components/audio/mp4SampleExamples.ts'
import { formatFraction } from '../src/data/exactRational.ts'

const [aac, opus, compact, pcm] = mp4SampleExamples.map(({ tables }) => tables)
const versionOne = (entries) => ({ version: 1, entries })
const edit = (segmentDuration, mediaTime, mediaRate = 1) => ({ segmentDuration, mediaTime, mediaRate })

test('sample 10,000 resolves the second stsc run, mono description and exact AAC byte and time ranges', () => {
  const index = buildMp4SampleIndex(aac)
  const before = index.sample(9992)
  const after = index.sample(9993)
  assert.deepEqual([before.chunk, before.descriptionIndex, after.chunk, after.descriptionIndex], [1249, 1, 1250, 2])
  const s = index.sample(10_000)
  assert.deepEqual([s.chunk, s.chunkFirstSample, s.chunkRun, s.descriptionIndex], [1251, 9997, 2, 2])
  assert.equal(s.description.config, '11 88')
  assert.equal(s.chunkOffset, 5_124_096n)
  assert.equal(s.relativeOffset, 978n)
  assert.deepEqual(s.byteRange, { start: 5_125_074n, end: 5_125_434n })
  assert.deepEqual([s.dts, s.pts, s.duration, index.mediaDuration], [10_238_976n, 10_238_976n, 1024n, 10_248_192n])
  assert.equal(formatFraction(s.presentation[0].start), '639872/3')
  assert.equal(formatFraction(index.trackDuration), '213480')
  assert.deepEqual(index.sample(1).presentation, [])
  assert.equal(formatFraction(index.sample(10_008).presentation[0].end), '213480')
})

test('the published Xiph Opus track addresses both chunks and trims the first and last packet', () => {
  const index = buildMp4SampleIndex(opus)
  assert.equal(index.sample(13).byteRange.end, 13_096n)
  assert.deepEqual(index.sample(14).byteRange, { start: 13_096n, end: 14_073n })
  assert.equal(index.sample(18).byteRange.end, 17_790n)
  assert.equal(index.mediaDuration, 34_560n)
  const [head] = index.sample(1).presentation
  const [tail] = index.sample(18).presentation
  assert.deepEqual([head.start.numerator, head.end.numerator], [0n, 1608n])
  assert.deepEqual([tail.start.numerator, tail.end.numerator], [32_328n, 33_600n])
  assert.equal(index.previousSync(8), 8)
})

test('common stsz size uses the sample ordinal relative to its chunk', () => {
  const index = buildMp4SampleIndex(pcm)
  assert.equal(index.sampleCount, 960)
  assert.deepEqual(index.sample(480).byteRange, { start: 6012n, end: 6016n })
  assert.deepEqual(index.sample(481).byteRange, { start: 8192n, end: 8196n })
  assert.deepEqual(index.sample(960).byteRange, { start: 10_108n, end: 10_112n })
  assert.equal(formatFraction(index.trackDuration), '20')
})

test('compact sizes, co64 beyond 2^53, signed ctts and a leading empty edit', () => {
  const index = buildMp4SampleIndex(compact)
  const first = index.sample(1)
  assert.equal(first.pts, -48n)
  assert.equal(first.compositionOffset, -48n)
  assert.deepEqual(first.presentation.map((span) => [formatFraction(span.start), formatFraction(span.end)]), [['20', '121/3']])
  const fourth = index.sample(4)
  assert.deepEqual(fourth.byteRange, { start: 9_007_199_254_742_396n, end: 9_007_199_254_742_681n })
  assert.equal(fourth.compositionRun, 2)
  assert.equal(index.sample(6).decodeRun, 2)
  assert.deepEqual([index.sample(6).dts, index.sample(6).duration], [5120n, 960n])
  assert.equal(formatFraction(index.trackDuration), '145')
})

test('compact nibble and uint8 size values index identically once unpacked', () => {
  for (const fieldSize of [4, 8]) {
    const index = buildMp4SampleIndex({
      ...compact,
      sizes: { kind: 'stz2', fieldSize, sizes: new Uint8Array([3, 15, 7, 1, 2, 0]) },
    })
    assert.equal(index.sample(2).relativeOffset, 3n)
    assert.equal(index.sample(2).size, 15n)
    assert.deepEqual(index.sample(6).byteRange, { start: 9_007_199_254_743_003n, end: 9_007_199_254_743_003n })
  }
})

test('a packet can appear in two edits with different clipped intervals', () => {
  const index = buildMp4SampleIndex({
    ...pcm,
    edits: versionOne([edit(10n, -1n), edit(1n, 0n), edit(8n, -1n), edit(1n, 0n)]),
  })
  assert.deepEqual(index.sample(1).presentation.map(({ edit, start, end }) => [edit, formatFraction(start), formatFraction(end)]), [
    [2, '10', '481/48'], [4, '19', '913/48'],
  ])
  assert.deepEqual(index.sample(800).presentation, [])
})

test('media duration stays exact with a uint32-sized common sample table and delta', () => {
  const samples = 0xffffffff
  const index = buildMp4SampleIndex({
    ...pcm,
    sizes: { kind: 'stsz', count: samples, commonSize: samples },
    chunkOffsets: { kind: 'co64', entries: [0n] },
    stsc: [{ firstChunk: 1, samplesPerChunk: samples, descriptionIndex: 1 }],
    stts: [{ count: samples, delta: samples }],
    mdatPayloads: undefined,
  })
  assert.equal(index.mediaDuration, 18_446_744_065_119_617_025n)
  assert.equal(index.sample(samples).byteRange.end, 18_446_744_065_119_617_025n)
  assert.equal(index.sample(samples).dts, 18_446_744_060_824_649_730n)
})

test('stss distinguishes absent, empty and populated tables and validates each lookup', () => {
  const index = buildMp4SampleIndex({ ...opus, syncSamples: [3, 14] })
  assert.equal(index.previousSync(1), null)
  assert.equal(index.sample(3).isSync, true)
  assert.equal(index.previousSync(13), 3)
  assert.equal(index.previousSync(18), 14)
  assert.equal(buildMp4SampleIndex({ ...opus, syncSamples: [] }).previousSync(18), null)
  for (const n of [0, 19, -1, NaN, 1.25]) {
    assert.throws(() => index.sample(n), /Sample number/)
    assert.throws(() => index.previousSync(n), /Sample number/)
  }
})

test('unsigned ctts v0 accepts uint32 offsets and the v1 non-output sentinel skips mapping', () => {
  const table = { ...pcm, edits: versionOne([edit(1n, 0x1_0000_0000n - 1n)]) }
  const unsigned = buildMp4SampleIndex({ ...table, ctts: { version: 0, runs: [{ count: 960, offset: 0xffffffff }] } })
  assert.equal(unsigned.sample(1).pts, 0xffffffffn)
  assert.equal(unsigned.sample(1).presentation[0].start.numerator, 0n)
  const nonOutput = buildMp4SampleIndex({
    ...pcm,
    ctts: { version: 1, runs: [{ count: 1, offset: -0x8000_0000 }, { count: 959, offset: 0 }] },
    edits: versionOne([edit(1n, -0x8000_0000n)]),
  })
  assert.deepEqual(nonOutput.sample(1).presentation, [])
})

test('data reference controls the coordinate space and optional local mdat validation', () => {
  const description = { ...pcm.descriptions[0], dataReferenceIndex: 2 }
  const tables = { ...pcm, descriptions: [description], dataReferences: [{ selfContained: true }, { selfContained: false }] }
  const index = buildMp4SampleIndex({ ...tables, mdatPayloads: [] })
  assert.deepEqual(index.sample(1).byteRange, { start: 4096n, end: 4100n })
  assert.equal(index.sample(1).dataReference.selfContained, false)
  assert.throws(() => buildMp4SampleIndex({ ...pcm, mdatPayloads: [{ start: 4097n, end: 10_112n }] }), /outside an mdat/)
  assert.throws(() => buildMp4SampleIndex({ ...pcm, mdatPayloads: [{ start: 4096n, end: 5000n }, { start: 8192n, end: 10_112n }] }), /outside an mdat/)
})

test('malformed sample tables and out-of-range offsets fail before sample lookup', () => {
  const bad = [
    [{ mediaTimescale: 0 }, /Media timescale/],
    [{ stsc: [{ ...pcm.stsc[0], firstChunk: 2 }] }, /stsc first chunk/],
    [{ stsc: [pcm.stsc[0], pcm.stsc[0]] }, /stsc next chunk/],
    [{ stsc: [{ ...pcm.stsc[0], descriptionIndex: 2 }] }, /description index/],
    [{ stsc: [{ ...pcm.stsc[0], samplesPerChunk: 1 }] }, /stsc coverage/],
    [{ stsc: [{ ...pcm.stsc[0], samplesPerChunk: 481 }] }, /stsc covers more/],
    [{ descriptions: [{ format: 'mp4a', dataReferenceIndex: 0 }] }, /Data reference index/],
    [{ stts: [{ count: 959, delta: 1 }] }, /stts coverage/],
    [{ stts: [{ count: 960, delta: 0 }] }, /stts duration/],
    [{ ctts: { version: 0, runs: [{ count: 960, offset: -1 }] } }, /ctts offset/],
    [{ ctts: { version: 1, runs: [{ count: 959, offset: -1 }] } }, /ctts coverage/],
    [{ ctts: { version: 2, runs: [] } }, /ctts version/],
    [{ syncSamples: [7, 7] }, /stss/],
    [{ sizes: { kind: 'stsz', count: 960, commonSize: 0 } }, /stsz common size/],
    [{ sizes: { kind: 'stz2', fieldSize: 4, sizes: [16] } }, /stz2 sample size/],
    [{ sizes: { kind: 'stz2', fieldSize: 12, sizes: [] } }, /stz2 field width/],
    [{ chunkOffsets: { kind: 'stco', entries: [4096n, 0x1_0000_0000n] } }, /Chunk offset/],
    [{ chunkOffsets: { kind: 'co64', entries: [0n, (1n << 64n) - 1n] }, mdatPayloads: undefined }, /Chunk end/],
    [{ edits: versionOne([edit(1n, 0n, 0)]) }, /Only rate-one/],
    [{ edits: { version: 0, entries: [edit(0x1_0000_0000n, 0n)] } }, /segment duration/],
  ]
  for (const [change, error] of bad) assert.throws(() => buildMp4SampleIndex({ ...pcm, ...change }), error)
})

test('a zero-duration final sample stays addressable and an empty initialization has no samples', () => {
  const index = buildMp4SampleIndex({ ...pcm, stts: [{ count: 959, delta: 1 }, { count: 1, delta: 0 }] })
  assert.equal(index.sample(960).duration, 0n)
  assert.equal(index.sample(960).byteRange.end, 10_112n)
  const empty = buildMp4SampleIndex({
    ...pcm, sizes: { kind: 'stsz', sizes: [] }, chunkOffsets: { kind: 'stco', entries: [] }, stsc: [], stts: [],
  })
  assert.equal(empty.sampleCount, 0)
  assert.equal(empty.mediaDuration, 0n)
  assert.throws(() => empty.sample(1), /Sample number/)
})
