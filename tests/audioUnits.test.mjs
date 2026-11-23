import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audioHierarchy, audioUnitId } from '../src/components/audio/audioUnits.ts'
import { captureFifoExamples, createCaptureFifo, finishCaptureFifo, pushCaptureBlock } from '../src/components/audio/captureFifo.ts'
import { pcmMemory } from '../src/components/audio/pcmMemory.ts'

const s16 = { kind: 'signed', storageBits: 16, validBits: 16 }
const stereo = { frames: 5n, channels: 2, format: s16, alignmentBytes: 16n, baseByte: 0n, backing: 'shared-buffer' }

test('AAC counts and grouping depend on rate and packaging while duration is channel invariant', () => {
  const flat = audioHierarchy({ codec: 'aac', packaging: 'mp4-file', rateHz: 48000, channels: 2 })
  const segment = audioHierarchy({ codec: 'aac', packaging: 'mp4-segment', rateHz: 48000, channels: 8 })
  const film = audioHierarchy({ codec: 'aac', packaging: 'mp4-file', rateHz: 44100, channels: 1 })
  assert.deepEqual(flat.codecFrameDuration, { numerator: 8n, denominator: 375n })
  assert.deepEqual(segment.codecFrameDuration, flat.codecFrameDuration)
  assert.deepEqual(film.codecFrameDuration, { numerator: 256n, denominator: 11025n })
  assert.deepEqual(flat.chunkDuration, { numerator: 32n, denominator: 375n })
  assert.deepEqual(segment.segmentDuration, { numerator: 32n, denominator: 125n })
  assert.equal(segment.chunkDuration, undefined)
  assert.equal(flat.segmentDuration, undefined)
  assert.ok(segment.relationships.some(({ parent, firstChild, count }) => parent?.kind === 'media-segment' && firstChild.kind === 'container-sample' && count === 12n))
  assert.deepEqual(flat.relationships.find(({ kind }) => kind === 'maps-to'), {
    kind: 'maps-to', from: audioUnitId('packet', 0n), to: audioUnitId('container-sample', 0n),
  })
  assert.equal(flat.relationships.find(({ parent }) => parent?.kind === 'sample-frame').count, 2n)
  assert.equal(segment.relationships.find(({ parent }) => parent?.kind === 'sample-frame').count, 8n)
  assert.throws(() => audioUnitId('packet', -1n), /nonnegative bigint/)
})

test('Opus packet groups whole codec frames and uses a distinct RTP clock', () => {
  const config = { codec: 'opus', packaging: 'opus-rtp', rateHz: 12000, channels: 1, durationQuarterMs: 40, framesPerPacket: 3 }
  const opus = audioHierarchy(config)
  assert.equal(opus.codecFrameFrames, 120n)
  assert.equal(opus.packetFrames, 360n)
  assert.equal(opus.rtpTimestampTicks, 1440n)
  assert.deepEqual(opus.packetDuration, { numerator: 3n, denominator: 100n })
  assert.equal(opus.hasContainer, false)
  assert.equal(opus.relationships.some(({ kind }) => kind === 'maps-to'), false)
  assert.equal(audioHierarchy({ ...config, durationQuarterMs: 10, framesPerPacket: 48 }).packetFrames, 1440n)
  assert.throws(() => audioHierarchy({ ...config, durationQuarterMs: 240, framesPerPacket: 3 }), /120 ms/)
  assert.throws(() => audioHierarchy({ ...config, framesPerPacket: 1.5 }), /whole frames/)
  assert.throws(() => audioHierarchy({ ...config, rateHz: 44100 }), /Sample rate/)
  assert.throws(() => audioHierarchy({ ...config, channels: 6 }), /Channel count/)
  assert.throws(() => audioHierarchy({ ...config, codec: 'aac' }), /requires Opus/)
})

test('stereo words distinguish packed strides from padded contiguous and independent planes', () => {
  const packed = pcmMemory({ ...stereo, layout: 'packed' })
  const planar = pcmMemory({ ...stereo, layout: 'planar' })
  const split = pcmMemory({ ...stereo, layout: 'planar', backing: 'per-plane-buffer' })
  assert.equal(packed.frameStride, 4n)
  assert.equal(packed.paddingBytes, 12n)
  assert.equal(packed.address(2n, 1).startByte, 10n)
  assert.equal(packed.address(2n, 1).endByte, 12n)
  assert.equal(planar.frameStride, 2n)
  assert.equal(planar.paddingBytes, 6n)
  assert.equal(planar.planePointer(1).byteOffset, 16n)
  assert.equal(planar.address(2n, 1).startByte, 20n)
  assert.equal(planar.address(2n, 1).endByte, 22n)
  assert.equal(planar.allocationCount, 1)
  assert.equal(split.allocationCount, 2)
  assert.equal(split.address(2n, 1).pointer.allocationId, 1)
  assert.equal(split.address(2n, 1).startByte, 4n)
  for (const memory of [packed, planar, split]) {
    assert.equal(memory.payloadBytes, 20n)
    assert.equal(memory.reservedBytes, 32n)
  }
})

test('surround and 16-channel allocations preserve exact large byte offsets', () => {
  const cases = [
    { channels: 1, packed: 6n, planar: 6n },
    { channels: 6, packed: 51n, planar: 86n },
    { channels: 8, packed: 69n, planar: 118n },
    { channels: 16, packed: 141n, planar: 246n },
  ]
  const baseByte = 1n << 60n
  for (const { channels, packed, planar } of cases) {
    const config = { ...stereo, channels, baseByte, format: { kind: 'signed', storageBits: 24, validBits: 24 } }
    assert.equal(pcmMemory({ ...config, layout: 'packed' }).address(2n, channels - 1).startByte, baseByte + packed)
    assert.equal(pcmMemory({ ...config, layout: 'planar' }).address(2n, channels - 1).startByte, baseByte + planar)
  }
  const layout = 'planar'
  const memory = pcmMemory({ ...stereo, layout, frames: 1n << 54n })
  assert.equal(memory.address(0n, 1).startByte, 1n << 55n)
  assert.throws(() => memory.address(-1n, 0), /Sample index/)
  assert.throws(() => memory.address(1n << 54n, 0), /Frame index/)
  assert.throws(() => memory.address(0n, 2), /Channel index/)
  assert.throws(() => memory.planePointer(2), /Plane index/)
  assert.throws(() => pcmMemory({ ...stereo, layout, alignmentBytes: 3n }), /power of two/)
  assert.throws(() => pcmMemory({ ...stereo, layout, baseByte: 2n }), /satisfy alignment/)
})

function replay(blocks, size = 1024n) {
  let state = createCaptureFifo(size)
  return blocks.map((frames) => {
    const step = pushCaptureBlock(state, frames)
    state = step.after
    return step
  })
}

test('fixed capture blocks emit only after the queue reaches a complete input', () => {
  const steps = replay(captureFifoExamples.fixed)
  assert.deepEqual(steps.map(({ after }) => after.pendingFrames), [256n, 512n, 768n, 0n, 256n])
  assert.deepEqual(steps.map(({ submissions }) => submissions.length), [0, 0, 0, 1, 0])
  assert.deepEqual(steps[3].submissions[0].sources.map(({ startFrame, frames }) => [startFrame, frames]),
    [[0n, 256n], [256n, 256n], [512n, 256n], [768n, 256n]])
})

test('a variable capture callback can span multiple full encoder inputs and leave an ordered residue', () => {
  const steps = replay(captureFifoExamples.variable)
  assert.deepEqual(steps.map(({ after }) => after.pendingFrames), [300n, 800n, 152n, 252n])
  assert.deepEqual(steps[2].submissions.map(({ startFrame, sources }) => ({
    startFrame, parts: sources.map(({ block, blockOffset, frames }) => [block.index, blockOffset, frames]),
  })), [
    { startFrame: 0n, parts: [[0n, 0n, 300n], [1n, 0n, 500n], [2n, 0n, 224n]] },
    { startFrame: 1024n, parts: [[2n, 224n, 1024n]] },
  ])
  const state = steps.at(-1).after
  assert.deepEqual(state.pending.map(({ blockOffset, frames }) => [blockOffset, frames]), [[1248n, 152n], [0n, 100n]])
  assert.equal(steps[1].after.pending[1].frames, 500n)
  for (const policy of ['pad', 'short', 'drop']) {
    const result = finishCaptureFifo(state, policy)
    assert.equal(result.after.ended, true)
    assert.equal(result.after.pendingFrames, 0n)
    assert.equal(result.drainEncoder, true)
    if (policy === 'drop') {
      assert.equal(result.submissions.length, 0)
      assert.equal(result.discarded.reduce((total, { frames }) => total + frames, 0n), 252n)
    } else {
      const tail = result.submissions[0]
      assert.equal(tail.index, 2n)
      assert.equal(tail.startFrame, 2048n)
      assert.equal(tail.actualFrames, 252n)
      assert.equal(tail.paddingFrames, policy === 'pad' ? 772n : 0n)
      assert.deepEqual(tail.sources, state.pending)
    }
    assert.throws(() => pushCaptureBlock(result.after, 256n), /Capture has ended/)
    assert.throws(() => finishCaptureFifo(result.after, policy), /Capture has ended/)
  }
})

test('empty and exact-boundary streams drain without a further submission and invalid sizes fail', () => {
  const empty = createCaptureFifo(1024n)
  const exact = pushCaptureBlock(empty, 1024n).after
  for (const state of [empty, exact]) {
    assert.equal(finishCaptureFifo(state, 'pad').submissions.length, 0)
    assert.equal(finishCaptureFifo(state, 'short').discarded.length, 0)
    assert.equal(finishCaptureFifo(state, 'drop').drainEncoder, true)
  }
  assert.throws(() => createCaptureFifo(0n), /must be positive/)
  assert.throws(() => pushCaptureBlock(empty, 0n), /must contain/)
  assert.throws(() => pushCaptureBlock(empty, -1n), /nonnegative/)
  assert.throws(() => pushCaptureBlock(createCaptureFifo(1n), 4097n), /at most 4096/)
  assert.throws(() => finishCaptureFifo(empty, 'garbage'), /Unknown/)
})
