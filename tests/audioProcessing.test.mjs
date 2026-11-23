import assert from 'node:assert/strict'
import test from 'node:test'
import { processingPresets, processingTrace } from '../src/components/audio/audioProcessingModel.ts'

const stepOf = (steps, node) => steps.find(step => step.node === node)

function assertValidItem(item) {
  if (item.kind === 'packaged') {
    assert.ok(item.items.length)
    for (const child of item.items) assertValidItem(child)
    return
  }
  assert.ok(item.bytes > 0n)
  assert.ok(item.timing.base.numerator > 0n && item.timing.base.denominator > 0n)
  assert.ok(item.timing.duration > 0n)
  if (item.kind === 'pcm') {
    assert.equal(item.timing.base.denominator, BigInt(item.rate))
    assert.equal(item.timing.duration, item.frames)
    assert.equal(item.values.length, item.layout.length)
    assert.equal(item.bytes, item.frames * BigInt(item.layout.length) * (item.format === 'f32 planar' ? 4n : 2n))
    assert.ok(item.values.every(Number.isFinite))
  }
}

test('all nine presets have deterministic, connected and bounded transitions', () => {
  assert.equal(Object.keys(processingPresets).length, 9)
  for (const preset of Object.keys(processingPresets)) {
    const steps = processingTrace(preset)
    assert.deepEqual(steps, processingTrace(preset))
    assert.ok(['source', 'capture'].includes(steps[0].node))
    assert.ok(['mux', 'sink'].includes(steps.at(-1).node))
    for (const [index, step] of steps.entries()) {
      assert.ok(step.event && step.state && step.latency)
      assert.ok(step.from.every(prior => prior >= 0 && prior < index))
      for (const item of step.input) {
        assert.ok(step.from.some(prior => steps[prior].output.includes(item)), `Missing producer for ${preset}: ${step.event}`)
        assertValidItem(item)
      }
      for (const item of step.output) assertValidItem(item)
      if (step.buffer) {
        assert.ok(step.buffer.before >= 0n && step.buffer.after >= 0n)
        if (step.buffer.capacity !== undefined) {
          assert.ok(step.buffer.before <= step.buffer.capacity)
          assert.ok(step.buffer.after <= step.buffer.capacity)
        }
      }
    }
  }
  assert.throws(() => processingTrace('__proto__'), /Unknown processing preset/)
})

test('transcode drains decoder first, preserves trim, then drains encoder before mux', () => {
  const steps = processingTrace('transcode')
  assert.deepEqual(steps.map(step => step.node), ['source', 'demux', 'decode', 'decode', 'trim', 'fifo', 'fifo', 'encode', 'encode', 'mux'])
  const decoded = steps.filter(step => step.node === 'decode')
  assert.deepEqual(decoded.map(step => step.output[0].frames), [2048n, 1024n])
  assert.deepEqual(decoded.map(step => [step.buffer.before, step.buffer.after]), [[0n, 1n], [1n, 0n]])
  assert.deepEqual(steps[4].input.map(item => item.timing.pts), [0n, 2048n])
  assert.equal(steps[4].output[0].frames, 1472n)
  assert.deepEqual(steps.at(-1).input.map(packet => packet.tag), ['New A0', 'New A1', 'New A2'])
  assert.deepEqual(steps.at(-1).input.map(packet => packet.timing.pts), [-1024n, 0n, 1024n])
})

test('resampling retains history and flushes 26 delayed output frames without a discontinuity', () => {
  const steps = processingTrace('resample')
  const resampled = steps.filter(step => step.node === 'resample')
  assert.deepEqual(resampled.map(step => step.output[0].frames), [454n, 480n, 26n])
  assert.deepEqual(resampled.map(step => step.output[0].timing.pts), [0n, 454n, 934n])
  assert.deepEqual(resampled.map(step => step.buffer.after), [26n, 26n, 0n])
  assert.equal(882n * 48000n, 960n * 44100n)
})

test('remapping permutes speaker values and mixing changes the values and byte width only', () => {
  const remapped = stepOf(processingTrace('remap'), 'remap')
  const [order] = remapped.output
  assert.deepEqual(order.layout, ['FL', 'FC', 'FR', 'BL', 'BR', 'LFE'])
  assert.deepEqual(order.values, [0.4, 0.3, -0.2, 0.1, -0.1, 0.8])
  assert.equal(order.bytes, remapped.input[0].bytes)
  assert.deepEqual(order.timing, remapped.input[0].timing)
  const mixed = stepOf(processingTrace('mix'), 'mix')
  const [stereo] = mixed.output
  assert.ok(Math.abs(stereo.values[0] - 0.682842712474619) < 1e-12)
  assert.ok(Math.abs(stereo.values[1] - (-0.05857864376269)) < 1e-12)
  assert.deepEqual(stereo.timing, mixed.input[0].timing)
  assert.equal(stereo.bytes * 3n, mixed.input[0].bytes)
})

test('stream copy preserves tagged payload identity while changing timestamp units', () => {
  const steps = processingTrace('remux')
  assert.deepEqual(steps.map(step => step.node), ['source', 'demux', 'copy', 'mux'])
  const [input] = steps[2].input
  const [output] = steps[2].output
  assert.equal(output.tag, input.tag)
  assert.equal(output.id, input.id)
  assert.equal(output.bytes, 233n)
  assert.equal(output.timing.pts, 1000n)
  assert.equal(output.timing.base.denominator, 1000n)
  assert.equal(output.timing.duration, 21n)
  assert.equal(input.timing.pts, 48000n)
  assert.equal(input.timing.duration, 1024n)
  assert.equal(output.audio.rate, 48000)
})

test('live capture carries residuals, pads before encoder drain and closes the fMP4 fragment last', () => {
  const steps = processingTrace('live')
  const fifoSteps = steps.filter(step => step.node === 'fifo')
  assert.deepEqual(fifoSteps.map(step => step.buffer.after), [640n, 256n, 448n, 0n])
  assert.deepEqual(fifoSteps.map(step => step.output.length), [0, 1, 0, 1])
  assert.match(fifoSteps[1].output[0].tag, /block 0\[0, 640\) \+ block 1\[0, 384\)/)
  assert.match(fifoSteps[3].output[0].tag, /448 program \+ 576 zero/)
  assert.deepEqual(steps.slice(-4).map(step => step.event), ['Finish PCM submissions', 'Submit PCM and receive available packets', 'Drain encoder', 'Close the final media fragment'])
  const [fragment] = steps.at(-1).output
  assert.deepEqual(fragment.items.map(packet => packet.timing.dts), [0n, 1024n, 2048n])
  assert.match(fragment.note, /\[256, 489\), \[489, 746\), \[746, 957\)/)
})

test('A/V path joins independently timed packets and audio-only path discards video before decode', () => {
  const av = processingTrace('av')
  const [container] = av.at(-1).output
  assert.deepEqual(container.items.map(item => item.codec), ['AAC-LC', 'AAC-LC', 'AAC-LC', 'HEVC'])
  assert.deepEqual(container.items.map(item => item.timing.base.denominator), [48000n, 48000n, 48000n, 90000n])
  assert.ok(av.at(-1).from.includes(av.findIndex(step => step.node === 'encodeVideo')))
  const audio = processingTrace('audioOnly')
  const select = stepOf(audio, 'select')
  assert.equal(select.input.length, 4)
  assert.equal(select.output.length, 3)
  assert.ok(select.output.every(item => item.audio))
  const [wave] = audio.at(-1).output
  assert.equal(wave.format, 'WAVE')
  assert.equal(wave.items[0].bytes, 5888n)
  assert.deepEqual(wave.items[0].values, [13107, -6554])
})

test('two-pass gain applies the 4 dB linear multiplier while keeping PCM timing', () => {
  const steps = processingTrace('loudness')
  assert.deepEqual(steps.map(step => step.node), ['source', 'measure', 'gain', 'pack', 'mux'])
  const { input: [input], output: [output] } = stepOf(steps, 'gain')
  assert.deepEqual(output.timing, input.timing)
  assert.ok(Math.abs(output.values[0] - 0.6339572769844454) < 1e-12)
  assert.match(stepOf(steps, 'measure').state, /predicted peak is -2 dBTP/i)
})
