import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audioVideoGrid, displayAtDeadline, independentClockError, simulatePlayback } from '../src/components/audio/audioSyncModel.ts'
import { rational } from '../src/data/exactRational.ts'

test('same-origin grids expose the recurrence for integer and NTSC rates', () => {
  const at30 = audioVideoGrid(48000n, 1024n, '30', rational(0n), rational(0n))
  assert.deepEqual(at30.boundary, { first: rational(0n), period: rational(8n, 15n), audioIndex: 0n, videoIndex: 0n })
  const ntsc = audioVideoGrid(48000n, 1024n, '30000/1001', rational(0n), rational(0n))
  assert.deepEqual(ntsc.boundary.period, rational(8008n, 375n))
})

test('independent origins can align later or have no shared boundary', () => {
  const at30 = audioVideoGrid(48000n, 1024n, '30', rational(0n), rational(8n, 375n))
  assert.deepEqual(at30.boundary, { first: rational(8n, 375n), period: rational(8n, 15n), audioIndex: 1n, videoIndex: 0n })
  const shifted = audioVideoGrid(48000n, 1024n, '30', rational(0n), rational(1n, 1000000n))
  assert.equal(shifted.boundary, undefined)
  const bothNegative = audioVideoGrid(48000n, 1024n, '30', rational(-1n), rational(-1n))
  assert.deepEqual(bothNegative.boundary.first, rational(-1n))
})

test('signed ppm and initial offset map to exact audio and video error', () => {
  const lead = independentClockError(rational(3600n), rational(0n), 50n, 48000n, '30')
  assert.deepEqual(lead.milliseconds, rational(180n))
  assert.deepEqual(lead.audioFrames, rational(8640n))
  assert.deepEqual(lead.videoFrames, rational(27n, 5n))
  const lag = independentClockError(rational(3600n), rational(15n, 1000n), -50n, 48000n, '30000/1001')
  assert.deepEqual(lag.milliseconds, rational(-165n))
  assert.deepEqual(lag.videoFrames, rational(-450n, 91n))
})

test('deadline decision accepts equality and excludes a frame that is early or not decoded yet', () => {
  const frames = [{ id: 0, ptsFrames: 0, readyMs: 10 }, { id: 1, ptsFrames: 1920, readyMs: 81 }, { id: 2, ptsFrames: 3840, readyMs: 80 }]
  assert.deepEqual(displayAtDeadline(frames, -1, 9, 0), { next: -1, dropped: 0, action: 'Wait' })
  assert.deepEqual(displayAtDeadline(frames, -1, 10, 0), { next: 0, dropped: 0, action: 'Show' })
  assert.equal(displayAtDeadline(frames, 0, 80, 3839).action, 'Repeat')
  assert.deepEqual(displayAtDeadline(frames, 0, 80, 3840), { next: 2, dropped: 1, action: 'Drop and show' })
  assert.equal(displayAtDeadline(frames, 2, 81, 3840).action, 'Repeat')
})

test('callbacks conserve PCM and identify underruns without shifting presentation', () => {
  const settings = { networkMs: 30, earlyBufferMs: 70, jitterMs: 20, outputMs: 20, driftPpm: 0 }
  const buffered = simulatePlayback(settings)
  assert.equal(buffered[9].callbackFrames, 0)
  assert.equal(buffered[11].callbackFrames, 480)
  assert.equal(buffered[11].masterFrames, -480)
  assert.equal(buffered.at(-1).silenceTotal, 0)
  const late = simulatePlayback({ networkMs: 20, earlyBufferMs: 0, jitterMs: 140, outputMs: 0, driftPpm: 2000 })
  assert.ok(late.some(row => row.encodedPackets > 0))
  assert.ok(late.some(row => row.silence > 0))
  assert.ok(late.some(row => row.dropped > 0))
  assert.ok(late.every(row => row.delivered + row.silence === row.callbackFrames && row.decodedFrames >= 0))
  assert.equal(late.at(-1).silenceTotal, late.reduce((sum, row) => sum + row.silence, 0))
  const fast = simulatePlayback({ ...settings, driftPpm: 1000 }).at(-1)
  const slow = simulatePlayback({ ...settings, driftPpm: -1000 }).at(-1)
  assert.equal(fast.consumed, 52852)
  assert.equal(slow.consumed, 52747)
})
