import assert from 'node:assert/strict'
import test from 'node:test'
import {
  divideRational, formatDecimal, formatFraction, parseRational, rational, rescaleTicks, roundRational,
  roundingPolicies, serializeRational, timeBase,
} from '../src/data/exactRational.ts'
import { formatSeconds, readStreamTime } from '../src/data/ffmpeg-internals/model.ts'
import {
  averageEncodedBitrate, channelMemory, clockDrift, cumulativeRounding, durationToFrames, dynamicRangeDb,
  frameCadence, framesToSeconds, pcmLevels, pcmStorage, resampleRatio, segmentAlignment,
} from '../src/components/audio/audioMathModel.ts'
import { audioFormulaIds, audioFormulaSearchRecords } from '../src/components/audio/audioFormulaIndex.ts'
import { audioFormulas } from '../src/components/audio/audioFormulas.ts'
import { audioChapters, buildAudioSearchIndex, searchAudioReference } from '../src/components/audio/referenceIndex.ts'

test('rationals normalize signs, parse exact decimals, and serialize independently of display rounding', () => {
  assert.deepEqual(rational(6n, -12n), { numerator: -1n, denominator: 2n })
  assert.deepEqual(parseRational('-.125'), rational(-1n, 8n))
  assert.deepEqual(parseRational(' +30 / -45 '), rational(-2n, 3n))
  assert.deepEqual(parseRational('0.00000000000000000001'), rational(1n, 10n ** 20n))
  assert.equal(formatDecimal(rational(1n, 3n)), '0.333333333333')
  assert.equal(formatFraction(rational(1n, 3n)), '1/3')
  assert.equal(formatDecimal(rational(999n, 1000n), 2), '1')
  assert.equal(formatDecimal(rational(-5n, 4n), 1), '−1.3')
  assert.equal(formatDecimal(rational(-3n, 2n), 0), '−2')
  const value = parseRational('18014398509481985/46')
  assert.equal(JSON.stringify(serializeRational(value)), '{"numerator":"18014398509481985","denominator":"46"}')
})

test('each named policy handles signed inexact values, ties and exact integers', () => {
  const cases = [
    ['toward-zero', [2n, -2n, 2n, -2n, 3n, -3n]],
    ['away-from-zero', [3n, -3n, 3n, -3n, 4n, -4n]],
    ['floor', [2n, -3n, 2n, -3n, 3n, -4n]],
    ['ceil', [3n, -2n, 3n, -2n, 4n, -3n]],
    ['nearest-away', [2n, -2n, 3n, -3n, 4n, -4n]],
    ['nearest-even', [2n, -2n, 2n, -2n, 4n, -4n]],
  ]
  for (const [policy, expected] of cases) {
    const actual = ['2.25', '-2.25', '2.5', '-2.5', '3.5', '-3.5'].map((value) => roundRational(parseRational(value), policy))
    assert.deepEqual(actual, expected, policy)
    assert.equal(roundRational(rational(-9007199254740993n), policy), -9007199254740993n)
  }
  assert.equal(roundRational(parseRational('-2.75'), 'nearest-even'), -3n)
  assert.deepEqual(cases.map(([policy]) => policy), Object.keys(roundingPolicies))
})

test('rescaling reports signed error and accepts positive multi-numerator time bases', () => {
  const result = rescaleTicks(-1n, timeBase(1n, 48000n), timeBase(1n, 90000n), 'nearest-away')
  assert.deepEqual(result, {
    exactTicks: rational(-15n, 8n), ticks: -2n, errorTicks: rational(-1n, 8n), errorSeconds: rational(-1n, 720000n),
  })
  const large = 996932297083400139918n
  const converted = rescaleTicks(large, timeBase(1001n, 30000n), timeBase(1n, 90000n), 'nearest-even')
  assert.equal(converted.ticks, large * 3003n)
  assert.deepEqual(converted.errorSeconds, rational(0n))
  assert.equal(rescaleTicks(1n, timeBase(1n, 2n), timeBase(1n, 1n), 'nearest-even').ticks, 0n)
  assert.equal(rescaleTicks(-1n, timeBase(1n, 2n), timeBase(1n, 1n), 'nearest-away').ticks, -1n)
  const ffmpeg = readStreamTime('2', '1001', '30000')
  assert.deepEqual(ffmpeg, { num: 2002n, den: 30000n })
  assert.equal(formatSeconds(-1n, 10n ** 20n), '−0')
  assert.equal(formatSeconds(ffmpeg.num, ffmpeg.den), '0.066733333333')
  assert.match(readStreamTime('-9223372036854775808', '1', '1').error, /Unknown/)
  assert.equal(rescaleTicks(-(1n << 63n), timeBase(1n, 1n), timeBase(1n, 1n), 'floor').ticks, -(1n << 63n))
})

test('PCM duration is invariant across channel counts, and memory offsets stay precise', () => {
  const mono = pcmStorage(48000n, 48000, 1, 16)
  const stereo = pcmStorage(48000n, 48000, 2, 16)
  const surround = pcmStorage(48000n, 48000, 6, 16)
  for (const [channels, pcm] of [[1n, mono], [2n, stereo], [6n, surround]]) {
    assert.deepEqual(pcm.durationSeconds, { numerator: 48000n, denominator: 48000n })
    assert.equal(pcm.sampleFrames, 48000n)
    assert.equal(pcm.samplesPerChannel, 48000n)
    assert.equal(pcm.scalarSamples, 48000n * channels)
    assert.equal(pcm.totalBytes, 96000n * channels)
    assert.equal(pcm.bitsPerSecond, 768000n * channels)
  }
  assert.equal(stereo.bytesPerFrame, 4n)
  assert.equal(stereo.scalarSamples, 96000n)
  assert.equal(stereo.totalBytes, 192000n)
  assert.equal(stereo.bitsPerSecond, 1536000n)
  const base = 900719925474099312345n
  assert.deepEqual(channelMemory(48000n, 2, 16, 10n, 1n, base), {
    packed: base + 42n, planar: base + 96020n, planeBytes: 96000n, totalBytes: 192000n, bytesPerSample: 2n,
  })
  assert.equal(pcmStorage(1n, 48000, 6, 24).totalBytes, 18n)
  assert.equal(pcmStorage(1n, 48000, 6, 32).totalBytes, 24n)
  assert.deepEqual(framesToSeconds(base, 48000), rational(base, 48000n))
  assert.equal(durationToFrames(rational(1n, 100000n), 48000, 'ceil').ticks, 1n)
})

test('encoded bitrate, codec cadence, drift and resampling preserve exact ratios', () => {
  assert.deepEqual(averageEncodedBitrate(32000n, rational(2n)), rational(128000n))
  assert.deepEqual(averageEncodedBitrate(1n, rational(3n)), rational(8n, 3n))
  assert.deepEqual(frameCadence(960n, 48000), { seconds: rational(1n, 50n), unitsPerSecond: rational(50n) })
  assert.deepEqual(frameCadence(1024n, 48000), { seconds: rational(8n, 375n), unitsPerSecond: rational(375n, 8n) })
  assert.deepEqual(resampleRatio(44100, 48000), rational(160n, 147n))
  assert.deepEqual(clockDrift(48000, rational(60n), rational(-100n)), {
    actualRate: rational(239976n, 5n), excessFrames: rational(-288n), errorSeconds: rational(-3n, 500n),
  })
})

test('absolute rounding avoids accumulation and whole-unit alignment handles long timelines', () => {
  const data = cumulativeRounding(rational(8n, 375n), 300n, timeBase(1n, 1000n), 'nearest-away')
  assert.equal(data.repeatedTicks, 6300n)
  assert.deepEqual(data.repeatedErrorTicks, rational(-100n))
  assert.equal(data.total.ticks, 6400n)
  assert.deepEqual(data.total.errorTicks, rational(0n))
  const align = (index) => segmentAlignment(rational(2n), index, 1024n, 48000, 'nearest-away')
  assert.deepEqual([1n, 2n, 3n, 4n].map((index) => align(index).timelineUnitsThisSegment), [94n, 94n, 93n, 94n])
  const fourth = align(4n)
  assert.deepEqual(fourth.idealUnitsPerSegment, rational(375n, 4n))
  assert.equal(fourth.fixedBoundaryFrames, 385024n)
  assert.equal(fourth.timelineBoundaryFrames, 384000n)
  assert.deepEqual(fourth.fixedErrorSeconds, rational(8n, 375n))
  assert.deepEqual(fourth.timelineErrorSeconds, rational(0n))
  const huge = (1n << 65n) + 2n
  assert.equal(align(huge).timelineBoundaryFrames, huge * 96000n + 512n)
  assert.deepEqual(align(huge).timelineErrorSeconds, rational(4n, 375n))
  for (let index = 1n; index < 200n; index++) {
    const { numerator, denominator } = align(index).timelineErrorSeconds
    assert.ok(numerator * 375n <= denominator * 4n && numerator * 375n >= -denominator * 4n)
  }
})

test('signal level specifies the amplitude reference and treats silence as negative infinity', () => {
  const levels = pcmLevels([0, 1, 0, -1], 0.5)
  assert.equal(levels.peak, 1)
  assert.equal(levels.peakDbfs, 0)
  assert.ok(Math.abs(levels.rms - Math.SQRT1_2) < 1e-12)
  assert.ok(Math.abs(levels.rmsDbfs + 3.01029995664) < 1e-10)
  assert.ok(Math.abs(levels.peakDb - 6.02059991328) < 1e-10)
  assert.equal(pcmLevels([0, 0], 1).rmsDbfs, -Infinity)
  assert.equal(pcmLevels([1e300, -1e300], 1).rms, 1e300)
  assert.equal(dynamicRangeDb(1, 0.0001), 80)
})

test('reject invalid inputs before performing calculations', () => {
  for (const input of ['', '.', '1e-2', '3//4', '1/0']) assert.throws(() => parseRational(input), RangeError)
  assert.throws(() => divideRational(rational(1n), rational(0n)), /nonzero/)
  assert.throws(() => timeBase(0n, 48000n), /positive/)
  assert.throws(() => timeBase(1n, -48000n), /positive/)
  assert.throws(() => roundRational(rational(1n), 'unknown'), /Unknown/)
  assert.throws(() => formatDecimal(rational(1n), -1), /decimal places/)
  assert.throws(() => framesToSeconds(-1n, 48000), /nonnegative/)
  assert.throws(() => framesToSeconds(1n, Number.MAX_SAFE_INTEGER + 1), /safe integer/)
  assert.throws(() => pcmStorage(1n, 48000, 0, 16), /Channel count/)
  assert.throws(() => pcmStorage(1n, 48000, 1, 12), /storage/)
  assert.throws(() => channelMemory(1n, 2, 16, 1n, 0n, 0n), /Frame index/)
  assert.throws(() => channelMemory(1n, 2, 16, 0n, -1n, 0n), /Channel index/)
  assert.throws(() => channelMemory(1n, 2, 16, 0n, 0n, -1n), /Byte size/)
  assert.throws(() => averageEncodedBitrate(1n, rational(0n)), /positive/)
  assert.throws(() => durationToFrames({ numerator: 1n, denominator: -2n }, 48000, 'ceil'), /positive denominator/)
  assert.throws(() => divideRational(rational(1n), { numerator: 1n, denominator: 0n }), /positive denominator/)
  assert.throws(() => frameCadence(0n, 48000), /positive/)
  assert.throws(() => clockDrift(48000, rational(1n), rational(-1000000n)), /positive/)
  assert.throws(() => segmentAlignment(rational(2n), 0n, 1024n, 48000, 'ceil'), /Boundary index/)
  assert.throws(() => pcmLevels([NaN], 1), /finite/)
  assert.throws(() => dynamicRangeDb(0.1, 0), /positive/)
})

test('every published formula has a working default, related formulas and a searchable deep link', () => {
  const search = buildAudioSearchIndex(audioChapters, audioFormulaSearchRecords)
  assert.equal(audioFormulaIds.length, 14)
  assert.equal(new Set(audioFormulaIds).size, audioFormulaIds.length)
  for (const record of audioFormulaSearchRecords) {
    const formula = audioFormulas[record.anchor]
    const defaults = Object.fromEntries(formula.fields.map(({ id, initial }) => [id, initial]))
    assert.ok(formula.calculate(defaults).every(([label, value]) => label && value), record.anchor)
    assert.ok(formula.related.every((id) => audioFormulaIds.includes(id)))
    assert.ok(searchAudioReference(search, record.title).includes(record))
  }
  assert.equal(searchAudioReference(search, 'block align')[0].anchor, 'bytes-per-frame')
})
