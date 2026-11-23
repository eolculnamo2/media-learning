import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { diagnoseAudio, faultCases } from '../src/components/audio/audioDiagnosticModel.ts'
import { diagnosticCases } from '../src/components/audio/audioDiagnosticCases.ts'
import { diagnosticFixtures } from '../src/components/audio/audioDiagnosticFixtures.ts'
import { scanAdts, adtsScanLimits } from '../src/components/audio/adtsModel.ts'
import { createBoundedByteReader } from '../src/components/audio/boundedByteReader.ts'
import { mp4LocalLimits, scanLocalMp4 } from '../src/components/audio/mp4LocalModel.ts'
import { inspectMp4Fragments, fragmentReadLimits } from '../src/components/audio/mp4FragmentReader.ts'

const baseline = diagnoseAudio('healthy')

const expectedChanges = {
  clock: ['clockShort', 'clockLong'],
  missing: ['units', 'packetSteps'],
  tick: ['units', 'packetSteps'],
  endian: ['word', 'pcmCode'],
  stereo: ['channelMarkers'],
  rate: ['signaledRate', 'interpretedHz'],
  tfdt: ['fragmentTiming'],
  producer: ['playback'],
  priming: ['trim'],
}

test('all nine faults change only their intended evidence', () => {
  assert.equal(Object.keys(faultCases).length, 10)
  for (const [id, expected] of Object.entries(expectedChanges)) {
    const trace = diagnoseAudio(id)
    const changed = Object.keys(trace).filter(key =>
      JSON.stringify(trace[key], (_, v) => typeof v === 'bigint' ? v.toString() : v)
      !== JSON.stringify(baseline[key], (_, v) => typeof v === 'bigint' ? v.toString() : v),
    )
    assert.deepEqual(changed.sort(), expected.sort(), id)
  }
  assert.deepEqual(diagnoseAudio('healthy'), baseline)
})

test('fault evidence reconciles counts, byte order, clock slope and timestamps', () => {
  assert.deepEqual(diagnoseAudio('clock').clockLong, { numerator: 60n, denominator: 1n })
  assert.equal(diagnoseAudio('missing').units.length, 7)
  assert.equal(diagnoseAudio('missing').packetSteps[0], 1024n)
  assert.deepEqual(diagnoseAudio('tick').packetSteps.slice(0, 2), [1n, -1n])
  assert.equal(diagnoseAudio('endian').pcmCode, 13330)
  assert.deepEqual(diagnoseAudio('stereo').channelMarkers, ['R=−0.50', 'L=+0.25'])
  assert.equal(diagnoseAudio('rate').signaledRate, 44100n)
  assert.equal(diagnoseAudio('tfdt').fragmentTiming.delta, 1024n)
  assert.ok(diagnoseAudio('producer').playback.totals.underrunFrames > 0)
  assert.equal(baseline.playback.totals.underrunFrames, 0)
  assert.equal(diagnoseAudio('priming').trim.presented.end - baseline.trim.presented.end, 1024n)
})

async function reader(path, limits) {
  const bytes = await readFile(new URL(`../${path}`, import.meta.url))
  return createBoundedByteReader(BigInt(bytes.length), async (start, end) => bytes.subarray(Number(start), Number(end)), limits)
}

test('fixture ADTS positions and size arithmetic match the ffprobe transcript', async () => {
  const { path, output } = diagnosticFixtures.adts
  const trace = await scanAdts(await reader(path, adtsScanLimits))
  assert.equal(trace.status, 'complete')
  const packets = output.split('\n').slice(0, 4)
  assert.equal(packets.length, trace.records.length)
  for (const [index, record] of trace.records.entries()) {
    assert.equal(record.header.rateHz, 48000)
    assert.ok(packets[index].endsWith(`|size=${record.header.frameLength}|pos=${record.offset}`))
  }
  assert.equal(trace.offset, 348n)
})

test('recorded trim and fragment evidence reconcile with the fixture model', async () => {
  assert.match(diagnosticFixtures.trim.output, /skip_samples=1024/)
  assert.match(diagnosticFixtures.trim.output, /discard_padding=256/)
  const flat = await scanLocalMp4(await reader(diagnosticFixtures.trim.path, mp4LocalLimits))
  const audio = flat.tracks[0]
  assert.equal(audio.index.sampleCount, 5)
  const [edit] = audio.tables.edits.entries
  assert.equal(edit.mediaTime, 1024n)
  assert.equal(edit.segmentDuration, 3840n)
  assert.equal(audio.media.duration - edit.mediaTime - edit.segmentDuration, 256n)
  const { path, output } = diagnosticFixtures.fragments
  const actual = await inspectMp4Fragments(await reader(path, fragmentReadLimits))
  assert.match(output, /dts=5211\|duration=1024\|size=80\|pos=2506/)
  assert.equal(actual.resolved[0].tracks[0].decodeEnd, 5211n)
  assert.equal(actual.resolved[1].tracks[0].decodeTime, 5211n)
  assert.equal(actual.resolved[1].tracks[0].runs[0].samples[0].bytes.start, 2506n)
})

test('catalog entries include all troubleshooting fields', () => {
  assert.equal(diagnosticCases.length, 17)
  for (const item of diagnosticCases) {
    for (const field of ['symptom', 'causes', 'evidence', 'command', 'fix']) assert.ok(item[field], item.id)
    assert.match(item.source[1], /^https:\/\//)
  }
})
