import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audioSegment, audioSwitch } from '../src/components/audio/audioStreamingModel.ts'
import { rational } from '../src/data/exactRational.ts'

test('cumulative nearest boundaries consume whole AAC units with bounded long-run error', () => {
  const sizes = []
  let previousEnd = 0n
  for (let index = 1n; index <= 10000n; index++) {
    const row = audioSegment(index, 'cumulative', '30000/1001')
    if (index <= 4n) sizes.push(row.unitCount)
    assert.equal(row.globalStart, previousEnd)
    assert.equal(row.durationTicks, row.unitCount * 1024n)
    assert.equal(row.tfdt, row.globalStart)
    assert.ok((row.globalEnd - row.targetEnd * 48000n) ** 2n <= 512n ** 2n)
    previousEnd = row.globalEnd
  }
  assert.deepEqual(sizes, [94n, 94n, 93n, 94n])
  assert.equal(previousEnd, 960000000n)
})

test('fixed counts diverge in opposite directions, and video boundaries use a fractional frame rate', () => {
  assert.deepEqual(audioSegment(1n, 'floor', '30000/1001').error, rational(-2n, 125n))
  const row = audioSegment(1n, 'ceil', '30000/1001')
  assert.deepEqual(row.error, rational(2n, 375n))
  assert.deepEqual(row.duration, rational(752n, 375n))
  assert.equal(row.videoFrame, 60n)
  assert.deepEqual(row.videoEnd, rational(1001n, 500n))
})

test('discontinuity starts a new tfdt origin and preserves mapped boundaries and manifest duration', () => {
  const a = audioSegment(4n, 'cumulative', '30', 5n)
  const b = audioSegment(5n, 'cumulative', '30', 5n)
  const c = audioSegment(6n, 'cumulative', '30', 5n)
  assert.equal(a.globalEnd, b.mappingOffset)
  assert.equal(b.tfdt, 0n)
  assert.equal(b.startsNewTimeline, true)
  assert.equal(c.startsNewTimeline, false)
  assert.equal(c.tfdt, b.durationTicks)
  assert.equal(c.tfdt + c.mappingOffset, c.globalStart)
  assert.deepEqual(b.duration, rational(b.globalEnd - b.globalStart, 48000n))
})

test('a switch models config, priming or preroll, and signed presentation faults independently', () => {
  assert.equal(audioSwitch('bitrate', 0n, true).changesConfig, false)
  assert.equal(audioSwitch('rate', 5n, true).continuity, 'Gap')
  assert.deepEqual(audioSwitch('rate', 0n, false).presentedOffset, rational(-256n, 11025n))
  assert.deepEqual(audioSwitch('codec', 0n, true).discarded, rational(2n, 25n))
  assert.equal(audioSwitch('codec', 0n, false).continuity, 'Overlap')
  assert.equal(audioSwitch('layout', 0n, true).changesConfig, true)
})
