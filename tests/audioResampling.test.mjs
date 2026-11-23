import assert from 'node:assert/strict'
import test from 'node:test'
import { compareResampling, makeResamplerTrace } from '../src/components/audio/audioResamplingExamples.ts'
import { createAudioResampler, resamplingRatio, simulateClockCorrection } from '../src/components/audio/audioResamplingModel.ts'

const close = (actual, expected, tolerance = 1e-12) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected} beyond ${tolerance}`,
)

test('reduced ratios establish exact output counts and fractional phases', () => {
  assert.deepEqual(resamplingRatio(44100, 48000), { up: 160, down: 147 })
  assert.deepEqual(resamplingRatio(48000, 44100), { up: 147, down: 160 })
  assert.deepEqual(resamplingRatio(48000, 48000), { up: 1, down: 1 })
  const linear = createAudioResampler({ inputRateHz: 44100, outputRateHz: 48000, method: 'linear' })
  assert.deepEqual(linear.push([0]), [0])
  const { index, phase, phaseDenominator, delayedOutputFrames } = linear.snapshot()
  assert.deepEqual([index, phase, phaseDenominator, delayedOutputFrames], [0, 147, 160, 1])
  const output = linear.push(Float64Array.from({ length: 440 }, (_, index) => index + 1))
  close(output[0], 147 / 160)
  assert.equal(output[159], 147)
  assert.equal(output.length + 1 + linear.flush().length, 480)
})

test('all methods preserve output across input partitions and empty pushes', () => {
  const samples = Float64Array.from({ length: 171 }, (_, index) => Math.sin(index * 0.79) + 0.1)
  for (const method of ['nearest', 'linear', 'windowedSinc']) {
    for (const [inputRateHz, outputRateHz] of [[44100, 48000], [48000, 16000], [32000, 96000], [48000, 44100], [48000, 48000], [64000, 1000], [1000, 64000]]) {
      const options = { inputRateHz, outputRateHz, method }
      const contiguous = createAudioResampler(options)
      const split = createAudioResampler(options)
      const expected = [...contiguous.push(samples), ...contiguous.flush()]
      const actual = []
      for (let offset = 0; offset < samples.length; offset += 4) {
        const chunk = samples.subarray(offset, offset + 4)
        actual.push(...split.push(chunk))
        assert.deepEqual(split.push([]), [])
        const state = split.snapshot()
        assert.ok(state.historyFrames + state.bufferedAheadFrames <= 48)
        assert.equal(state.emitted + state.delayedOutputFrames, Math.ceil(state.received * outputRateHz / inputRateHz))
      }
      actual.push(...split.flush())
      assert.deepEqual(actual, expected)
      assert.equal(actual.length, Math.ceil(samples.length * outputRateHz / inputRateHz))
      assert.deepEqual(split.snapshot(), contiguous.snapshot())
    }
  }
})

test('finite drain gives known zero-extended results and releases state', () => {
  const linear = createAudioResampler({ inputRateHz: 24000, outputRateHz: 48000, method: 'linear' })
  assert.deepEqual(linear.push([1, 3]), [1, 2, 3])
  assert.equal(linear.snapshot().delayedOutputFrames, 1)
  assert.deepEqual(linear.flush(), [1.5])
  assert.deepEqual(linear.flush(), [])
  assert.throws(() => linear.push([5]), /flushed/)
  const nearest = createAudioResampler({ inputRateHz: 24000, outputRateHz: 48000, method: 'nearest' })
  assert.deepEqual(nearest.push([1, 3]), [1, 3, 3])
  assert.deepEqual(nearest.flush(), [0])
  const empty = createAudioResampler({ inputRateHz: 48000, outputRateHz: 16000, method: 'windowedSinc' })
  assert.deepEqual(empty.flush(), [])
  assert.equal(empty.snapshot().emitted, 0)

  const trace = makeResamplerTrace('windowedSinc', 5)
  assert.deepEqual(trace.map(({ output }) => output.length), [0, 0, 3, 3, 4, 3, 3, 4])
  assert.deepEqual(trace[2].after.nextSupport, { first: -1, last: 10 })
  assert.equal(trace.at(-1).after.emitted, 20)
  assert.equal(trace.at(-1).after.historyFrames + trace.at(-1).after.bufferedAheadFrames, 0)
})

test('sinc comparison suppresses the independently predicted 4 kHz alias', () => {
  const example = compareResampling(16000, 12000)
  assert.equal(example.aliasHz, 4000)
  const [nearest, linear, sinc] = example.methods
  close(nearest.aliasAmplitude, 0.35)
  close(nearest.meanSquaredError, 0.35 ** 2 / 2)
  assert.deepEqual(linear.output, nearest.output)
  assert.ok(sinc.aliasAmplitude < 0.0002)
  assert.ok(sinc.meanSquaredError < 1e-7)
  const upsampled = compareResampling(96000, 12000)
  assert.equal(upsampled.aliasHz, undefined)
  close(upsampled.methods[2].bins[120].peakAmplitude, 0.35, 0.001)
})

const settings = { nominalRateHz: 48000, sourcePpm: 150, sinkPpm: 0, capacityFrames: 480, targetFrames: 240, steps: 600, correction: true }

test('fixed read step reaches the expected upper and lower queue bounds', () => {
  const extra = simulateClockCorrection({ ...settings, correction: false }).at(-1)
  assert.deepEqual([extra.clockErrorFrames, extra.occupancy, extra.totalOverrun, extra.totalUnderrun], [432, 480, 192, 0])
  const missing = simulateClockCorrection({ ...settings, sourcePpm: 0, sinkPpm: 150, correction: false }).at(-1)
  assert.deepEqual([missing.clockErrorFrames, missing.occupancy, missing.totalOverrun, missing.totalUnderrun], [-432, 0, 0, 192])
  const equal = simulateClockCorrection({ ...settings, sourcePpm: -200, sinkPpm: -200 }).at(-1)
  assert.deepEqual([equal.clockErrorFrames, equal.occupancy, equal.correctionPpm], [0, 240, 0])
})

test('feedback has the correct sign, preserves fractional demand and respects the slew, cap and occupancy bounds', () => {
  for (const sourcePpm of [150, -150, 1000, -1000]) {
    const trace = simulateClockCorrection({ ...settings, sourcePpm })
    const final = trace.at(-1)
    assert.equal(Math.sign(final.correctionPpm), Math.sign(sourcePpm))
    if (Math.abs(sourcePpm) === 150) {
      assert.equal(final.totalOverrun + final.totalUnderrun, 0)
      assert.ok(Math.abs(final.occupancy - settings.targetFrames) < 45)
    } else {
      assert.equal(Math.abs(final.correctionPpm), 500)
      assert.ok(final.totalOverrun + final.totalUnderrun > 0)
    }
    let demandMillionths = 0
    let inputFramesRead = 0
    for (let index = 1; index < trace.length; index++) {
      const sample = trace[index]
      const previous = trace[index - 1]
      assert.ok(sample.occupancy >= 0 && sample.occupancy <= settings.capacityFrames)
      assert.ok(Math.abs(sample.correctionPpm - previous.correctionPpm) <= 25)
      assert.equal(sample.occupancy, previous.occupancy + sample.incoming - sample.demand + sample.underrun - sample.overrun)
      demandMillionths += sample.sinkFrames * (1000000 + sample.correctionPpm)
      inputFramesRead += sample.demand
    }
    assert.equal(inputFramesRead * 1000000 + final.phaseMillionths, demandMillionths)
  }
  const long = simulateClockCorrection({ ...settings, sourcePpm: 150, sinkPpm: -25, steps: 6000 }).at(-1)
  assert.equal(long.clockErrorFrames, 5040)
})

test('invalid sample data and clock settings are rejected before conversion', () => {
  const options = { inputRateHz: 48000, outputRateHz: 16000, method: 'windowedSinc' }
  assert.throws(() => resamplingRatio(0, 48000), /whole sample rates/)
  assert.throws(() => createAudioResampler({ ...options, outputRateHz: 1 }), /rate ratio/)
  assert.throws(() => createAudioResampler({ ...options, radius: 0 }), /radius/)
  const resampler = createAudioResampler(options)
  assert.throws(() => resampler.push([1, Number.NaN]), /finite/)
  assert.throws(() => resampler.push(new Float64Array(16385)), /blocks/)
  assert.equal(resampler.snapshot().received, 0)
  assert.throws(() => simulateClockCorrection({ ...settings, sourcePpm: 5001 }), /clocks/)
  assert.throws(() => simulateClockCorrection({ ...settings, targetFrames: settings.capacityFrames }), /target/)
  assert.throws(() => simulateClockCorrection({ ...settings, steps: 6001 }), /steps/)
})
