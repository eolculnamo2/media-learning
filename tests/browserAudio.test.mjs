import assert from 'node:assert/strict'
import { test } from 'node:test'
import { browserAudioSpan, browserWorkletTrace } from '../src/components/audio/browserAudioModel.ts'

test('maps AAC track endpoints to distinct microsecond and graph grids', () => {
  assert.deepEqual(browserAudioSpan(45124n, 46148n), {
    startUs: 1023220n, endUs: 1046440n, durationUs: 23220n,
    firstContextFrame: 49115n, contextFrames: 1114n,
  })
  const spans = Array.from({ length: 7 }, (_, index) => {
    const start = BigInt(index) * 1024n
    return browserAudioSpan(start, start + 1024n)
  })
  assert.equal(spans.reduce((sum, span) => sum + span.durationUs, 0n), 162540n)
  assert.equal(spans.reduce((sum, span) => sum + span.contextFrames, 0n), 7802n)
  const preroll = browserAudioSpan(-1024n, 0n)
  assert.equal(preroll.startUs, -23220n)
  assert.equal(preroll.endUs, 0n)
  assert.throws(() => browserAudioSpan(1n, 0n), /precedes/)
})

test('a missed quantum advances the clock while preserving the PCM interval on FIFO resume', () => {
  const onTime = browserWorkletTrace(false)
  const late = browserWorkletTrace(true)
  assert.equal(onTime.at(-1).renderFrame, 128)
  assert.equal(late.at(-1).renderFrame, 256)
  assert.equal(late.at(-1).underrun, 128)
  assert.equal(onTime.at(-1).underrun, 0)
  for (const trace of [onTime, late]) {
    assert.equal(trace.at(-2).occupancy, 1114)
    const final = trace.at(-1)
    assert.equal(final.rendered, 128)
    assert.equal(final.occupancy, 986)
  }
})
