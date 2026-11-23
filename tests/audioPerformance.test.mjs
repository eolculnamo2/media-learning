import assert from 'node:assert/strict'
import { test } from 'node:test'
import { latencyBudget, latencyDefaults, pcmThroughput, throughputPresets } from '../src/components/audio/audioPerformanceModel.ts'

test('nine separate contributions give the same first-block latency with different completion rates', () => {
  const budget = latencyBudget(latencyDefaults)
  const ticksPerMs = 48_000_000n
  assert.equal(budget.ticksPerSecond, 48_000_000_000n)
  assert.equal(budget.blockTicks, 10n * ticksPerMs)
  assert.equal(budget.serialTicks, 73n * ticksPerMs)
  assert.equal(budget.pipelineTicks, 10n * ticksPerMs)
  assert.deepEqual(budget.serial[0].intervals.map(({ endTick }) => endTick / ticksPerMs), [2n, 12n, 17n, 21n, 36n, 56n, 58n, 68n, 73n])
  assert.deepEqual(budget.serial.map(({ finishTick }) => finishTick / ticksPerMs), [73n, 146n, 219n])
  assert.deepEqual(budget.pipeline.map(({ finishTick }) => finishTick / ticksPerMs), [73n, 83n, 93n])
  assert.deepEqual(budget.pipeline[0], budget.serial[0])
})

test('worker availability adds queueing only at the constrained stage', () => {
  const processing = latencyBudget({ ...latencyDefaults, processingUs: 15_000 })
  const decode = latencyBudget({ ...latencyDefaults, decodeUs: 20_000 })
  const ticksPerMs = 48_000_000n
  assert.equal(processing.pipelineTicks, 15n * ticksPerMs)
  assert.deepEqual(processing.pipeline.map(({ finishTick }) => finishTick / ticksPerMs), [84n, 99n, 114n])
  assert.equal(processing.pipeline[2].intervals.find(({ id }) => id === 'processingUs').queuedTicks, 10n * ticksPerMs)
  assert.equal(decode.pipelineTicks, 20n * ticksPerMs)
  assert.deepEqual(decode.pipeline.map(({ finishTick }) => finishTick / ticksPerMs), [91n, 111n, 131n])
  assert.equal(decode.pipeline[1].intervals.find(({ id }) => id === 'jitterUs').queuedTicks, 0n)
  assert.equal(decode.pipeline[1].intervals.find(({ id }) => id === 'decodeUs').queuedTicks, 10n * ticksPerMs)
})

test('fractional microseconds remain exact and passive stages do not limit capacity', () => {
  const variant = latencyBudget({ ...latencyDefaults, rateHz: 44100, frames: 128, processingUs: 0, decodeUs: 0, jitterUs: 1_000_000 })
  assert.equal(variant.ticksPerSecond, 44_100_000_000n)
  assert.equal(variant.blockTicks, 128_000_000n)
  assert.equal(variant.serialTicks, 128_000_000n + 44_100n * 1_037_000n)
  assert.equal(variant.pipelineTicks, variant.blockTicks)
  assert.equal(variant.pipeline[2].sourceTick, 256_000_000n)
})

test('stereo and dense cases count physical words, streams and resident buffers independently', () => {
  const stereo = pcmThroughput(throughputPresets.stereo)
  assert.equal(stereo.bytesPerFrame, 4n)
  assert.equal(stereo.bufferBytes, 192000n)
  assert.equal(stereo.trafficBytesPerSecond, 768000n)
  const dense = pcmThroughput(throughputPresets.dense)
  assert.deepEqual(dense, { frames: 192000n, bytesPerFrame: 64n, bufferBytes: 12288000n, payloadBytesPerSecond: 6144000n,
    allStreamsBytesPerSecond: 393216000n, residentBytes: 2359296000n, trafficPerStageBytesPerSecond: 786432000n,
    trafficBytesPerSecond: 2359296000n })
  const wider = pcmThroughput({ ...throughputPresets.surround, rateHz: 44100, durationMs: 1 })
  const packed = pcmThroughput({ ...throughputPresets.surround, rateHz: 44100, durationMs: 1, format: 's24' })
  assert.equal(wider.frames, 44n)
  assert.equal(wider.bytesPerFrame, 32n)
  assert.equal(wider.bufferBytes, 1408n)
  assert.equal(packed.bytesPerFrame, 24n)
  assert.equal(packed.bufferBytes, 1056n)
  assert.equal(packed.payloadBytesPerSecond, 1058400n)
})

test('bounds guard timing and storage without allocating workload buffers', () => {
  assert.throws(() => latencyBudget({ ...latencyDefaults, rateHz: 0 }), RangeError)
  assert.throws(() => latencyBudget({ ...latencyDefaults, frames: 0.5 }), RangeError)
  assert.throws(() => latencyBudget({ ...latencyDefaults, decodeUs: -1 }), RangeError)
  assert.throws(() => pcmThroughput({ ...throughputPresets.stereo, format: 'constructor' }), RangeError)
  assert.throws(() => pcmThroughput({ ...throughputPresets.stereo, streams: 0 }), RangeError)
  const maximum = pcmThroughput({ rateHz: 768000, channels: 256, streams: 4096, stages: 64, durationMs: 3600000, format: 'f64' })
  assert.equal(maximum.residentBytes, 1484340697497600000n)
})
