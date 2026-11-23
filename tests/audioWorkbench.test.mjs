import assert from 'node:assert/strict'
import test from 'node:test'
import { buildAudioWorkbench, workbenchLimits } from '../src/components/audio/audioWorkbenchModel.ts'
import { workbenchPresets } from '../src/components/audio/audioWorkbenchConfig.ts'

const make = (preset = 'aac', overrides = {}) => buildAudioWorkbench({ ...workbenchPresets[preset].config, ...overrides })

test('nine presets have consistent, complete half-open timelines', () => {
  const expected = {
    aac: [48000, 2, 297600n, 292n],
    music: [44100, 2, 273420n, 269n],
    opus: [48000, 2, 297600n, 311n],
    pcm: [96000, 8, 595200n, 2325n],
    contribution: [96000, 16, 595200n, 4650n],
    surround: [48000, 6, 297600n, 292n],
    drift: [48000, 2, 28800000n, 28126n],
    fmp4: [48000, 2, 297600n, 292n],
    trim: [48000, 2, 10224n, 14n],
  }
  assert.deepEqual(Object.keys(workbenchPresets), Object.keys(expected))
  for (const [id, counts] of Object.entries(expected)) {
    const workbench = make(id)
    assert.deepEqual([workbench.config.rateHz, workbench.channels.length, workbench.sourceFrames, workbench.totalUnits], counts)
    assert.equal(workbench.trim.presentedFrames, workbench.sourceFrames)
    assert.equal(workbench.unit(workbench.totalUnits - 1n).decoded.end, workbench.totalDecoded)
    assert.equal(workbench.segment(workbench.segmentCount - 1n).decoded.end, workbench.totalDecoded)
    assert.equal(workbench.segment(workbench.segmentCount - 1n).units.end, workbench.totalUnits)
  }
})

test('source, units, segments and trim share exact ranges with no phantom point selections', () => {
  const base = make()
  const origin = base.links({ kind: 'source', index: 0 })
  assert.equal(origin.decodedPoint, 1024n)
  assert.equal(origin.selectedUnit.index, 1n)
  assert.deepEqual(origin.selectedUnit.decoded, { start: 1024n, end: 2048n })
  assert.equal(origin.selectedUnit.dts, 1024n)
  assert.equal(origin.selectedSegment.index, 0n)
  const segment = base.links({ kind: 'segment', index: 1 })
  assert.equal(segment.sourcePoint, undefined)
  assert.equal(segment.selectedUnit, undefined)
  assert.deepEqual(segment.selectedSegment.units, { start: 94n, end: 188n })
  assert.deepEqual(segment.sourceRanges, [{ start: 95232n, end: 191488n }])
  const priming = base.links({ kind: 'unit', index: 0 })
  assert.deepEqual(priming.sourceRanges, [])
  assert.equal(priming.selectedSegment.index, 0n)
  for (const selection of [{ kind: 'bin', index: 2, windowStart: 10 }, { kind: 'callback', index: 0 }]) {
    const detached = base.links(selection)
    assert.deepEqual(detached.sourceRanges, [])
    assert.equal(detached.selectedUnit, undefined)
    assert.equal(detached.selectedSegment, undefined)
  }
  const independent = make('trim')
  const join = independent.links({ kind: 'source', index: 5112 })
  assert.equal(join.selectedClip.index, 1)
  assert.equal(join.selectedUnit.index, 8n)
  assert.equal(join.decodedPoint, 8192n)
  assert.deepEqual(independent.trim.placements.map(row => row.output), [{ start: 0n, end: 5112n }, { start: 5112n, end: 10224n }])
  assert.equal(independent.clips[1].decodedFrames - independent.clips[1].intended.end, 1032n)
  assert.equal(make('aac', { delay: 0 }).links({ kind: 'source', index: 0 }).selectedUnit.index, 0n)
})

test('quantized PCM words and channel addresses agree across packed and planar configurations', () => {
  const stereo = make()
  const left = stereo.pcm(0n, 0)
  const right = stereo.pcm(0n, 1)
  assert.deepEqual([...left.code.littleEndian], [0, 0])
  assert.equal(right.code.value, 11469)
  assert.equal(right.address.startByte, 2n)
  assert.equal(stereo.pcm(1n, 0).address.startByte, 4n)
  const planar = make('contribution')
  const last = planar.pcm(5n, 15)
  assert.equal(last.address.pointer.byteOffset, 35_712_000n)
  assert.equal(last.address.startByte, 35_712_020n)
  assert.equal(last.address.endByte, 35_712_024n)
  assert.equal(planar.modeBitrate, 49_152_000n)
})

test('flat and fragment addresses resolve the same selected unit sizes and media DTS', () => {
  const workbench = make('fmp4')
  const segment = workbench.segment(1n)
  const unit = workbench.unit(94n)
  const flat = workbench.sampleTable(94n).find(row => row.index === 94n)
  const fragment = workbench.fragmentPreview(segment, 94n)[0]
  assert.equal(unit.dts, 180480n)
  assert.equal(unit.duration, 1920n)
  assert.equal(flat.dts, unit.dts)
  assert.equal(fragment.dts, unit.dts)
  assert.equal(flat.size, 341n)
  assert.equal(fragment.size, flat.size)
  assert.deepEqual(flat.byteRange, { start: 32085n, end: 32426n })
  assert.deepEqual(fragment.bytes, { start: 32341n, end: 32682n })
  assert.equal(workbench.continuity(1n).expectedStart, 180480n)
  assert.equal(workbench.continuity(1n).delta, 0n)
  const nearVideo = workbench.timestamps(1024n)
  assert.equal(nearVideo.videoIndex, 1n)
  assert.deepEqual(nearVideo.videoTime, { numerator: 1001n, denominator: 60000n })
  assert.deepEqual(nearVideo.error, { numerator: 93n, denominator: 20000n })
  const coarse = make('aac', { timescale: 1 })
  assert.equal(coarse.unit(1n).duration, 0n)
  assert.equal(coarse.sampleTable(1n), undefined)
})

test('hour-long buffers remain bounded and callback selections update latency', () => {
  const workbench = make('contribution', { durationMs: 3_600_000, deviceFrames: 128, driftPpm: 100 })
  assert.equal(workbench.sourceFrames, 345600000n)
  assert.equal(workbench.totalUnits, 2700000n)
  assert.equal(workbench.memory.reservedBytes, 22118400000n)
  assert.equal(workbench.waveform(345000000n, 0).length, workbenchLimits.plotFrames)
  assert.equal(workbench.spectrum(345000000n, 0).length, 129)
  assert.equal(workbench.waveform(workbench.sourceFrames - 1n, 0).length, 1)
  assert.ok(workbench.sampleTable(workbench.totalUnits - 1n).length <= workbenchLimits.tableEntries)
  assert.ok(workbench.playback.callbacks.length <= workbenchLimits.callbacks)
  for (const callback of workbench.playback.callbacks) {
    assert.ok(callback.beforeRead.writeCursor - callback.beforeRead.readCursor <= 128)
    assert.ok(callback.read.after.writeCursor >= callback.read.after.readCursor)
  }
  const defaultBench = make()
  assert.deepEqual(defaultBench.latency(-1).queueTime, { numerator: 1n, denominator: 100n })
  assert.deepEqual(defaultBench.latency(0).queueTime, { numerator: 1n, denominator: 50n })
  assert.deepEqual(defaultBench.timestamps(48000n * 600n).drift.milliseconds, { numerator: 0n, denominator: 1n })
  assert.deepEqual(make('drift').timestamps(48000n * 600n).drift.milliseconds, { numerator: 60n, denominator: 1n })
})

test('invalid settings and out-of-bounds lookups report a controlled error', () => {
  assert.throws(() => make('aac', { durationMs: 0 }), /durationMs/)
  assert.throws(() => make('opus', { rateHz: 44100 }), /48 kHz/)
  assert.throws(() => make('aac', { unitFrames: 128 }), /frame size/)
  assert.throws(() => make('aac', { deviceFrames: 0 }), /deviceFrames/)
  assert.throws(() => make().unit(292n), /index/)
  assert.throws(() => make().segment(-1n), /index/)
})
