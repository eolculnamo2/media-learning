import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAudioSpecificConfig } from '../src/components/audio/audioSpecificConfig.ts'
import { ffmpegAudioProbeData } from '../src/components/audio/ffmpegAudioProbeData.ts'
import { ffmpegAudioFilterTrace, ffmpegAudioFrameMemory } from '../src/components/audio/ffmpegAudioModel.ts'

test('explicitly aligned planar and packed memory uses the n9.1 audio plane contract', () => {
  const planar = ffmpegAudioFrameMemory('fltp', 10, 1025)
  assert.equal(planar.planePayload, 4100n)
  assert.equal(planar.planeBytes, 4128n)
  assert.equal(planar.paddingBytes, 28n)
  assert.equal(planar.allocatedBytes, 41600n)
  assert.equal(planar.extendedBufCount, 2)
  assert.deepEqual(planar.planes[9], { lookup: 'extended_data[9]', alias: undefined, reference: 'extended_buf[1]' })
  assert.equal(planar.address(1024n, 9).planeOffset, 4096n)
  const packed = ffmpegAudioFrameMemory('s16', 10, 1025)
  assert.equal(packed.planeCount, 1)
  assert.equal(packed.planeBytes, 20512n)
  assert.equal(packed.address(1024n, 9).planeOffset, 20498n)
  assert.equal(packed.allocatedBytes, 20544n)
  assert.throws(() => ffmpegAudioFrameMemory('u24', 2, 100), RangeError)
  assert.throws(() => ffmpegAudioFrameMemory('fltp', 33, 100), RangeError)
  assert.throws(() => ffmpegAudioFrameMemory('fltp', 2, 0), RangeError)
  assert.throws(() => planar.address(1025n, 0), RangeError)
})

test('converter drain and frame regrouping preserve source duration on both recorded grids', () => {
  const trace = ffmpegAudioFilterTrace(48000)
  assert.deepEqual(trace[1].arrival, { pts: 0, samples: 1098 })
  assert.equal(trace[1].queued, 74)
  assert.deepEqual(trace.at(-3).arrival, { pts: 7663, samples: 17 })
  assert.equal(trace.at(-3).queued, 512)
  assert.deepEqual(trace.at(-2).submissions, [{ pts: 7168, samples: 512 }])
  assert.deepEqual(trace.flatMap(step => step.submissions).map(frame => frame.pts), [0, 1024, 2048, 3072, 4096, 5120, 6144, 7168])
  assert.equal(trace.flatMap(step => step.submissions).reduce((sum, frame) => sum + frame.samples, 0), 7680)
  const matched = ffmpegAudioFilterTrace(44100)
  assert.equal(matched.at(-3).name, 'Sink block 7')
  assert.deepEqual(matched.at(-2).submissions, [{ pts: 6144, samples: 912 }])
  assert.equal(7056n * 48000n, 7680n * 44100n)
  assert.throws(() => ffmpegAudioFilterTrace(96000), RangeError)
})

test('recorded ffprobe output reconciles coded duration, trim, metadata and decoded frame counts', () => {
  const expected = [[44100, 8, 7, 112, 3280], [48000, 9, 8, 512, 2766]]
  for (const [{ metadata, packets, frames }, [rate, packetCount, frameCount, discard, encodedBytes]] of ffmpegAudioProbeData.map((record, index) => [record, expected[index]])) {
    assert.equal(metadata.rate, rate)
    assert.equal(metadata.layout, 'stereo')
    assert.equal(metadata.fileSeconds, '0.160000')
    assert.equal(metadata.timeBase, `1/${rate}`)
    assert.equal(metadata.extradataSize, 5)
    const asc = parseAudioSpecificConfig(Uint8Array.from(Buffer.from(metadata.extradata.replaceAll(' ', ''), 'hex')))
    assert.equal(asc.coreRateHz, rate)
    assert.equal(packets.length, packetCount)
    assert.equal(frames.length, frameCount)
    assert.equal(packets[0].pts, -1024)
    assert.equal(packets[0].skip, metadata.initialPadding)
    assert.equal(packets.at(-1).discard, discard)
    assert.equal(packets.reduce((sum, packet) => sum + packet.bytes, 0), encodedBytes)
    assert.equal(packets.reduce((sum, packet) => sum + packet.duration - packet.skip - packet.discard, 0), metadata.durationTicks)
    assert.equal(frames.reduce((sum, frame) => sum + frame.samples, 0), metadata.durationTicks)
    for (const [index, packet] of packets.entries()) {
      assert.equal(packet.pts, packet.dts)
      if (index > 0) assert.equal(packet.offset, packets[index - 1].offset + packets[index - 1].bytes)
    }
  }
})
