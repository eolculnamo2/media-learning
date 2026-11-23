import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { inspectFragmentContinuity, resolveMovieFragments } from '../src/components/audio/mp4FragmentModel.ts'
import { fragmentReadLimits, inspectMp4Fragments } from '../src/components/audio/mp4FragmentReader.ts'

const largeTime = 9_007_199_254_740_999n
const example = {
  offset: 50n, sequence: 1, tracks: [
    { trackId: 1, baseDataOffset: 230n, decodeTime: largeTime, defaults: { duration: 600n }, runs: [
      { dataOffset: -30n, samples: [{ duration: 1024n, size: 20n, compositionOffset: -8n }, {}] }, { samples: [{}] },
    ] },
    { trackId: 2, decodeTime: 17n, defaults: { duration: 10n, size: 5n, descriptionIndex: 2 }, runs: [{ samples: [{}] }] },
  ],
}
const init = new Map([[1, { timescale: 48_000n, defaults: { duration: 44n, size: 9n, descriptionIndex: 1 } }]])
const mdat = [{ start: 200n, end: 245n }]

test('resolve multiple tracks/runs, signed offsets, large tfdt, exact PTS and inherited values', () => {
  const [{ tracks: [a, b] }] = resolveMovieFragments([example], init, mdat)
  const [first, second, third] = a.runs.flatMap(run => run.samples)
  assert.deepEqual([first.dts, first.pts, first.durationSource, first.sizeSource, first.descriptionSource], [largeTime, largeTime - 8n, 'trun', 'trun', 'trex'])
  assert.deepEqual([second.dts, second.durationSource, second.sizeSource, second.bytes], [largeTime + 1024n, 'tfhd', 'trex', { start: 220n, end: 229n }])
  assert.equal(a.runs[1].addressSource, 'previous run end')
  assert.equal(third.bytes.end, 238n)
  assert.deepEqual([b.baseDataOffset, b.baseSource, b.runs[0].samples[0].descriptionSource], [238n, 'preceding traf data end', 'tfhd'])
})

test('reject unavailable defaults, out-of-mdat and overlapping payloads', () => {
  assert.throws(() => resolveMovieFragments([example], new Map(), mdat), /missing sample size/)
  assert.throws(() => resolveMovieFragments([example], init, [{ start: 201n, end: 245n }]), /outside mdat/)
  const overlapping = { ...example, tracks: [example.tracks[0], { ...example.tracks[1], baseDataOffset: 220n }] }
  assert.throws(() => resolveMovieFragments([overlapping], init, mdat), /overlap/)
})

test('continue decode end by track across fragments, including an empty duration', () => {
  const track = { trackId: 1, defaults: { size: 1n, duration: 10n }, runs: [{ dataOffset: 40n, samples: [{}] }] }
  const fragments = [
    { offset: 0n, sequence: 1, tracks: [{ ...track, decodeTime: 200n }] },
    { offset: 100n, sequence: 2, tracks: [{ ...track, emptyDuration: true, runs: [] }] },
    { offset: 200n, sequence: 3, tracks: [track] },
  ]
  const result = resolveMovieFragments(fragments, new Map(), [{ start: 40n, end: 41n }, { start: 240n, end: 241n }])
  assert.deepEqual(result.map(({ tracks }) => [tracks[0].decodeTime, tracks[0].decodeEnd]), [[200n, 210n], [210n, 220n], [220n, 230n]])
  assert.equal(result[2].tracks[0].decodeSource, 'previous decode end')
})

test('continuity distinguishes missing, duplicate, overlap, and signaled resets by track', () => {
  const result = inspectFragmentContinuity([
    { sequence: 1, trackId: 1, start: 0n, end: 100n },
    { sequence: 3, trackId: 1, start: 200n, end: 300n },
    { sequence: 3, trackId: 1, start: 200n, end: 300n },
    { sequence: 3, trackId: 2, start: 0n, end: 1n },
    { sequence: 1, trackId: 1, start: 0n, end: 100n, discontinuity: true },
  ])
  assert.deepEqual(result.map(row => [row.timing, row.sequenceStatus]), [
    ['initial', 'in order'], ['gap', 'sequence gap'], ['overlap', 'duplicate sequence'], ['initial', 'in order'], ['new timeline', 'in order'],
  ])
})

const fixture = name => readFile(new URL(`./fixtures/${name}`, import.meta.url))
const reader = bytes => createBoundedByteReader(BigInt(bytes.length), async (start, end) => bytes.subarray(Number(start), Number(end)), fragmentReadLimits)

test('match independent ffprobe observations for two AAC tracks and standalone relative media', async () => {
  const file = await fixture('fragmented-audio.mp4')
  const inspection = await inspectMp4Fragments(reader(file))
  assert.equal(inspection.resolutionError, undefined)
  assert.equal(inspection.fragments.length, 3)
  assert.deepEqual([...inspection.tracks].map(([id, track]) => [id, track.timescale]), [[1, 48000n], [2, 44100n]])
  function observations(result) {
    return [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 0], [2, 0, 3], [2, 1, 3]].map(([fragment, track, index]) => {
      const sample = result.resolved[fragment].tracks[track].runs[0].samples[index]
      return [sample.dts, sample.pts, sample.duration, sample.bytes.start, sample.size]
    })
  }
  const ffprobe = [
    [0n, 0n, 1115n, 1448n, 130n], [1115n, 1115n, 1024n, 1578n, 75n], [0n, 0n, 1024n, 1904n, 153n],
    [5211n, 5211n, 1024n, 2506n, 80n], [4096n, 4096n, 1024n, 2902n, 83n],
    [12379n, 12379n, 736n, 3935n, 211n], [11264n, 11264n, 785n, 4454n, 190n],
  ]
  assert.deepEqual(observations(inspection), ffprobe)
  const separate = await inspectMp4Fragments(reader(await fixture('fragmented-audio-media.m4s')), reader(await fixture('fragmented-audio-init.mp4')))
  assert.equal(separate.resolutionError, undefined)
  assert.deepEqual(observations(separate), ffprobe.map(([dts, pts, duration, position, size]) => [dts, pts, duration, position - 1208n, size]))
})

test('reject truncated boxes, excessive declared entries and mismatched initialization', async () => {
  const file = await fixture('fragmented-audio.mp4')
  await assert.rejects(inspectMp4Fragments(reader(file.subarray(0, -1))), /beyond the file/)
  const trun = file.indexOf('trun')
  const mutated = Buffer.from(file)
  mutated.writeUInt32BE(4097, trun + 8)
  await assert.rejects(inspectMp4Fragments(reader(mutated)), /entry limit/)
  await assert.rejects(inspectMp4Fragments(reader(file), reader(file)), /own initialization/)
  const media = await fixture('fragmented-audio-media.m4s')
  const initFile = await fixture('fragmented-audio-init.mp4')
  const tfhd = media.indexOf('tfhd')
  media.writeUInt32BE(7, tfhd + 8)
  const result = await inspectMp4Fragments(reader(media), reader(initFile))
  assert.match(result.resolutionError, /missing from the initialization/)
})
