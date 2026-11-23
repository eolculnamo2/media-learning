import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { clipTrimPolicies, concatenateTrimmedClips, fixedUnitTrimTimeline, trimDecodedFrames } from '../src/components/audio/audioTrimModel.ts'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { mp4LocalLimits, scanLocalMp4 } from '../src/components/audio/mp4LocalModel.ts'
import { scanOggOpus } from '../src/components/audio/oggOpusModel.ts'

const range = (start, end) => ({ start, end })

async function fixtureReader(name, limits) {
  const data = await readFile(new URL(`./fixtures/${name}`, import.meta.url))
  return createBoundedByteReader(BigInt(data.length), async (start, end) => data.subarray(Number(start), Number(end)), limits)
}

test('empty, exact access-unit and residual cases preserve the input frame count', () => {
  for (const [source, lead, units, tail] of [
    [0n, 0n, 0n, 0n], [0n, 312n, 1n, 712n], [1024n, 0n, 1n, 0n],
    [2048n, 1024n, 3n, 0n], [5389n, 2112n, 8n, 691n],
  ]) {
    const timeline = fixedUnitTrimTimeline(source, lead, 1024n)
    assert.equal(timeline.accessUnits, units)
    assert.equal(timeline.decodedFrames, units * 1024n)
    assert.equal(timeline.frontDiscard, lead)
    assert.equal(timeline.endDiscard, tail)
    assert.deepEqual(timeline.intended, range(lead, lead + source))
    assert.deepEqual(timeline.presented, range(0n, source))
  }
})

test('invalid decoded intervals and encoder parameters fail closed', () => {
  for (const [decoded, start, end] of [[10n, -1n, 8n], [10n, 7n, 6n], [10n, 0n, 11n], [-1n, 0n, 0n]]) {
    assert.throws(() => trimDecodedFrames(decoded, range(start, end)), /trim start/)
  }
  for (const [source, lead, unit] of [[-1n, 0n, 1n], [0n, -1n, 1n], [0n, 0n, 0n]]) {
    assert.throws(() => fixedUnitTrimTimeline(source, lead, unit), /positive access-unit size/)
  }
  assert.throws(() => concatenateTrimmedClips([], 'unknown'), /Unknown trim policy/)
  assert.throws(() => concatenateTrimmedClips([{ decodedFrames: 1n, intended: range(1n, 3n) }], 'none'), /trim start/)
  assert.deepEqual(trimDecodedFrames(10n, range(10n, 10n)).presented, range(0n, 0n))
})

test('independently decoded clips retain the correct lead and tail under every policy', () => {
  const clips = [fixedUnitTrimTimeline(2500n, 1024n, 1024n), fixedUnitTrimTimeline(3840n, 1024n, 1024n)]
  for (const [policy, expectedTotal, expectedJoin, secondRetained] of [
    ['none', 9216n, range(3524n, 5120n), range(0n, 5120n)],
    ['front', 7168n, range(2500n, 3072n), range(1024n, 5120n)],
    ['end', 8388n, range(3524n, 4548n), range(0n, 4864n)],
    ['full', 6340n, range(2500n, 2500n), range(1024n, 4864n)],
  ]) {
    const result = concatenateTrimmedClips(clips, policy)
    const [first, second] = result.placements
    assert.equal(result.presentedFrames, expectedTotal)
    assert.equal(result.intendedFrames, 6340n)
    assert.equal(result.extraFrames, expectedTotal - 6340n)
    assert.deepEqual(result.joins, [expectedJoin])
    assert.deepEqual(second.retained, secondRetained)
    assert.equal(first.output.end, second.output.start)
    assert.equal(first.program.end - first.program.start, 2500n)
    assert.equal(second.program.end - second.program.start, 3840n)
  }
})

test('large offsets and empty clips keep exact placement without a unit-per-frame allocation', () => {
  const source = 9_007_199_254_740_993n
  const clips = [fixedUnitTrimTimeline(source, 1024n, 1024n), fixedUnitTrimTimeline(0n, 0n, 1024n), fixedUnitTrimTimeline(1n, 0n, 1024n)]
  assert.equal(clips[0].endDiscard, 1023n)
  const full = concatenateTrimmedClips(clips, 'full')
  assert.equal(full.presentedFrames, source + 1n)
  assert.deepEqual(full.placements[1].output, range(source, source))
  assert.deepEqual(full.joins, [range(source, source), range(source, source)])
  for (const policy of Object.keys(clipTrimPolicies)) {
    assert.equal(concatenateTrimmedClips([], policy).presentedFrames, 0n)
  }
})

test('shared trim coordinates agree with recorded AAC and Ogg Opus fixture timing', async () => {
  const movie = await scanLocalMp4(await fixtureReader('mp4-aac-48k.m4a', mp4LocalLimits))
  const [aac] = movie.tracks
  const aacTiming = fixedUnitTrimTimeline(3840n, 1024n, 1024n)
  assert.equal(aacTiming.accessUnits, BigInt(aac.index.sampleCount))
  assert.equal(aacTiming.decodedFrames, aac.media.duration)
  assert.equal(aacTiming.presented.end, movie.movie.duration)
  assert.equal(aacTiming.endDiscard, 256n)
  assert.deepEqual(aacTiming.intended, range(1024n, 4864n))

  const opus = await scanOggOpus(await fixtureReader('opus-mono-48k.opus', { maxReadBytes: 128 * 1024, maxTotalBytes: 128 * 1024 }))
  const opusTiming = fixedUnitTrimTimeline(3600n, 312n, 960n)
  assert.equal(opusTiming.accessUnits, BigInt(opus.audioPackets.length))
  assert.equal(opusTiming.decodedFrames, opus.timing.decodedEnd)
  assert.deepEqual(opusTiming.intended, range(opus.timing.firstPlayableGranule, opus.timing.presentedEnd))
  assert.equal(opusTiming.endDiscard, opus.timing.endTrim)
  assert.equal(opusTiming.presented.end, opus.timing.presentedTicks)
})
