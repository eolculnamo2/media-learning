import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createPlaybackRing, inspectPlaybackRing, playbackDeviceDefaults, readPlaybackRing,
  simulatePlaybackDevice, writePlaybackRing,
} from '../src/components/audio/audioPlaybackModel.ts'

test('a full ring shares a physical cursor with an empty ring and splits operations on wraparound', () => {
  const initial = createPlaybackRing(7, 5)
  const firstRead = readPlaybackRing(initial, 4, 'play-partial')
  const write = writePlaybackRing(firstRead.after, 6, 'drop-newest')
  assert.deepEqual(write.spans, [{ start: 5, end: 7 }, { start: 0, end: 4 }])
  assert.deepEqual(inspectPlaybackRing(write.after), {
    capacity: 7, occupancy: 7, readLocation: 4, writeLocation: 4,
    occupiedSpans: [{ start: 4, end: 7 }, { start: 0, end: 4 }],
  })
  const read = readPlaybackRing(write.after, 9, 'play-partial')
  assert.deepEqual(read.spans, [{ start: 4, end: 7 }, { start: 0, end: 4 }])
  assert.equal(read.played, 7)
  assert.equal(read.silence, 2)
  assert.equal(read.underrunFrames, 2)
  assert.deepEqual(inspectPlaybackRing(read.after), {
    capacity: 7, occupancy: 0, readLocation: 4, writeLocation: 4, occupiedSpans: [],
  })
})

test('a partial write preserves unread PCM and accounts for its suffix by policy', () => {
  const initial = createPlaybackRing(7, 5)
  const drop = writePlaybackRing(initial, 4, 'drop-newest')
  const defer = writePlaybackRing(initial, 4, 'backpressure')
  assert.deepEqual([drop.written, drop.dropped, drop.deferred], [2, 2, 0])
  assert.deepEqual([defer.written, defer.dropped, defer.deferred], [2, 0, 2])
  assert.deepEqual(drop.after, defer.after)
  assert.deepEqual(defer.spans, [{ start: 5, end: 7 }])
  assert.equal(defer.after.readCursor, initial.readCursor)
  const consumed = readPlaybackRing(defer.after, 3, 'play-partial')
  const retried = writePlaybackRing(consumed.after, defer.deferred, 'backpressure')
  assert.deepEqual([retried.written, retried.deferred, inspectPlaybackRing(retried.after).occupancy], [2, 0, 6])
})

test('wait-for-full holds queued PCM across underruns and plays the final partial callback', () => {
  const ring = createPlaybackRing(7, 2)
  const held = readPlaybackRing(ring, 4, 'wait-for-full')
  assert.deepEqual([held.played, held.held, held.underrunFrames], [0, 2, 4])
  assert.deepEqual(held.after, ring)
  const filled = writePlaybackRing(held.after, 3, 'backpressure')
  const recovered = readPlaybackRing(filled.after, 4, 'wait-for-full')
  assert.deepEqual([recovered.played, recovered.silence], [4, 0])
  const final = readPlaybackRing(recovered.after, 4, 'wait-for-full', true)
  assert.deepEqual([final.played, final.held, final.underrunFrames, final.tailPaddingFrames], [1, 0, 0, 3])
})

test('independent deadlines round once from the origin and ties write before reading', () => {
  const baseline = simulatePlaybackDevice(playbackDeviceDefaults)
  assert.equal(baseline.finished, true)
  assert.equal(baseline.callbacks.length, 13)
  assert.equal(baseline.callbacks[0].writes[0].timeUs, 10000)
  assert.equal(baseline.callbacks.at(-1).timeUs, 130000)
  assert.deepEqual(baseline.totals, {
    sourceFrames: 6240, written: 6240, played: 6240, dropped: 0, underrunFrames: 0, tailPaddingFrames: 0,
  })
  const drift = simulatePlaybackDevice({ ...playbackDeviceDefaults, devicePpm: 100, producerPpm: -100 })
  assert.equal(drift.deviceRateHz, 48004.8)
  assert.equal(drift.callbacks[0].timeUs, 10000)
  assert.equal(drift.callbacks[0].writes.length, 0)
  assert.equal(drift.callbacks[1].timeUs, 19999)
  assert.equal(drift.callbacks[1].writes[0].timeUs, 10002)
})

test('jitter exposes partial reads, dropped and deferred writes, then recovery at exact modeled times', () => {
  const settings = { ...playbackDeviceDefaults, capacity: 720, prefill: 360, producerJitterUs: 1500 }
  const drop = simulatePlaybackDevice(settings)
  const [first, second] = drop.callbacks
  assert.deepEqual([first.timeUs, first.read.played, first.read.underrunFrames], [10000, 360, 120])
  assert.deepEqual(second.writes.map(write => [write.timeUs, write.written, write.dropped]), [[11500, 480, 0], [18500, 240, 240]])
  assert.deepEqual(second.read.spans, [{ start: 360, end: 720 }, { start: 0, end: 120 }])
  assert.equal(inspectPlaybackRing(second.read.after).occupancy, 240)
  assert.equal(second.read.underrunFrames, 0)
  const defer = simulatePlaybackDevice({ ...settings, overflow: 'backpressure' })
  assert.equal(defer.callbacks[1].pendingFrames, 240)
  assert.deepEqual(defer.callbacks[2].writes.map(write => [write.sourceBlock, write.retry, write.written]), [[2, true, 240]])
  assert.equal(defer.finished, true)
  assert.equal(defer.totals.dropped, 0)
  assert.equal(defer.totals.played, 6120)
})

test('frame accounting and capacity invariants hold across policies, jitter, speeds and callback sizes', () => {
  for (const overflow of ['drop-newest', 'backpressure']) {
    for (const underrun of ['play-partial', 'wait-for-full']) {
      for (const producerPpm of [-300000, 0, 300000]) {
        for (const callbackFrames of [160, 320, 480]) {
          const result = simulatePlaybackDevice({
            ...playbackDeviceDefaults, overflow, underrun, producerPpm, callbackFrames,
            capacity: 700, prefill: 350, producerJitterUs: 1200, maxCallbacks: 100,
          })
          let previous = result.initial
          for (const { beforeRead, read, writes } of result.callbacks) {
            const accepted = writes.reduce((sum, write) => sum + write.written, 0)
            assert.equal(beforeRead.writeCursor - previous.writeCursor, accepted)
            assert.equal(read.after.readCursor - previous.readCursor, read.played)
            assert.equal(read.requested, read.played + read.silence)
            for (const ring of [beforeRead, read.after]) {
              const { occupancy, capacity, occupiedSpans } = inspectPlaybackRing(ring)
              assert.ok(occupancy >= 0 && occupancy <= capacity)
              assert.equal(occupiedSpans.reduce((sum, span) => sum + span.end - span.start, 0), occupancy)
            }
            for (const write of writes) assert.equal(write.requested, write.written + write.dropped + write.deferred)
            previous = read.after
          }
          assert.equal(result.finished, true)
          assert.equal(result.totals.sourceFrames, result.totals.dropped + result.totals.played)
        }
      }
    }
  }
})

test('bound malformed input and distinguish a truncated trace from a finished stream', () => {
  assert.throws(() => createPlaybackRing(0), RangeError)
  assert.throws(() => createPlaybackRing(7, 8), RangeError)
  assert.throws(() => writePlaybackRing(createPlaybackRing(7), 1.5, 'backpressure'), RangeError)
  assert.throws(() => readPlaybackRing(createPlaybackRing(7), -1, 'play-partial'), RangeError)
  assert.throws(() => simulatePlaybackDevice({ ...playbackDeviceDefaults, producerJitterUs: 5000 }), RangeError)
  assert.throws(() => simulatePlaybackDevice({ ...playbackDeviceDefaults, capacity: 479, underrun: 'wait-for-full' }), RangeError)
  assert.equal(simulatePlaybackDevice({ ...playbackDeviceDefaults, producerBlocks: 0, prefill: 0 }).callbacks.length, 0)
  assert.equal(simulatePlaybackDevice({ ...playbackDeviceDefaults, maxCallbacks: 1 }).finished, false)
})
