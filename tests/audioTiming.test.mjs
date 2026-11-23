import assert from 'node:assert/strict'
import test from 'node:test'
import { compareTimestampAccumulation, convertAudioTime } from '../src/components/audio/audioTimingModel.ts'
import { roundingPolicies } from '../src/data/exactRational.ts'

test('rescale signed PCM indices across unequal audio/video clocks and decimal units', () => {
  const units = { sampleRate: 48000n, audioTimescale: 44100n, videoRate: '30000/1001' }
  const rows = Object.fromEntries(convertAudioTime(-1024n, 'PCM frame', units, 'nearest-even').map(row => [row.unit, row]))
  assert.deepEqual(rows['Audio media tick'].exactTicks, { numerator: -4704n, denominator: 5n })
  assert.deepEqual(rows['Video frame tick'].exactTicks, { numerator: -640n, denominator: 1001n })
  assert.deepEqual(rows['90 kHz tick'].exactTicks, { numerator: -1920n, denominator: 1n })
  assert.equal(rows.ms.ticks, -21n)
  assert.deepEqual(rows.ms.errorSeconds, { numerator: 1n, denominator: 3000n })
})

test('AAC microsecond increments accumulate known one-hour and seven-day errors', () => {
  const hour = compareTimestampAccumulation(168750n, 1024n, 48000n, 1000000n, 'nearest-even')
  assert.equal(hour.perFrame, 3_599_943_750n)
  assert.equal(hour.cumulative, 3_600_000_000n)
  assert.deepEqual(hour.perFrameError, { numerator: -56_250n, denominator: 1n })
  const week = compareTimestampAccumulation(28_350_000n, 1024n, 48000n, 1000000n, 'nearest-even')
  assert.equal(week.carry, 604_800_000_000n)
  assert.equal(week.perFrameError.numerator, -9_450_000n)
})

test('incremental numerator carry agrees with cumulative rescale across signed origins and ties', () => {
  for (const policy of Object.keys(roundingPolicies)) {
    let whole = -24n
    let remainder = 0n
    for (let count = 0n; count < 50n; count++) {
      const result = compareTimestampAccumulation(count, 1n, 12n, 30n, policy, -24n)
      assert.equal(result.carry, result.cumulative)
      assert.equal(result.quotient, whole)
      assert.equal(result.remainder.numerator * 12n, remainder * result.remainder.denominator)
      remainder += 30n
      whole += remainder / 12n
      remainder %= 12n
    }
  }
  const integerStep = compareTimestampAccumulation(1_000_000_000n, 1024n, 48000n, 90000n, 'floor')
  assert.equal(integerStep.perFrame, integerStep.cumulative)
})
