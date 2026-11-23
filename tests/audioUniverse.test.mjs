import assert from 'node:assert/strict'
import test from 'node:test'
import { audioChapterHref, audioChapterNeighbors, audioChapters, buildAudioSearchIndex, searchAudioReference } from '../src/components/audio/referenceIndex.ts'
import { inspectUniverseStage, tracePoint, universeMetrics, universePresets } from '../src/components/audio/universePipeline.ts'

const preset = (id) => universePresets.find((candidate) => candidate.id === id)

test('stereo AAC budget represents one 1,024-frame interval at 48 kHz', () => {
  const metrics = universeMetrics(preset('aac-mp4'))
  assert.deepEqual(metrics, {
    sampleFrames: 1024, channelValues: 2048, durationMs: 21 + 1 / 3,
    bytesPerFrame: 4, pcmBytes: 4096, pcmBitsPerSecond: 1536000, budgetBytes: 341,
  })
})

test('mono RTP/Opus and packed 5.1 PCM have equal durations but different frame and byte counts', () => {
  const opus = universeMetrics(preset('call'))
  assert.equal(opus.sampleFrames, 960)
  assert.equal(opus.durationMs, 20)
  assert.equal(opus.budgetBytes, 80)
  assert.match(inspectUniverseStage(preset('call'), 'mux').algorithm, /960 ticks/)
  const surround = universeMetrics(preset('surround'))
  assert.equal(surround.sampleFrames, 1920)
  assert.equal(surround.durationMs, 20)
  assert.equal(surround.bytesPerFrame, 18)
  assert.equal(surround.pcmBytes, 34560)
  assert.equal(surround.pcmBitsPerSecond, 13824000)
  assert.equal(surround.budgetBytes, undefined)
  const contribution = universeMetrics(preset('contribution'))
  assert.equal(contribution.durationMs, 20)
  assert.equal(contribution.bytesPerFrame, 48)
  assert.equal(contribution.pcmBytes, 46080)
})

test('microphone pressure, voltage, quantization and gain map the same tone peak', () => {
  const quarterPeriod = 1 / 1760
  assert.deepEqual(tracePoint(quarterPeriod, 16, 0.5), {
    pressurePa: 0.2, microphoneMv: 2, adcVolts: 0.2, code: 6554, pcm: 6554 / 32768, processed: 3277 / 32768,
  })
  const negative = tracePoint(3 * quarterPeriod, 24, 1)
  assert.equal(negative.code, -1677722)
  assert.equal(negative.processed, -1677722 / 8388608)
})

test('preset paths match their representations and distinguish stream copy from encoding', () => {
  assert.deepEqual(preset('aac-mp4').stages, ['pressure', 'microphone', 'adc', 'process', 'encode', 'mux', 'transport', 'demux', 'decode', 'buffer', 'output'])
  assert.deepEqual(preset('dash').stages, ['transport', 'demux', 'decode', 'buffer', 'output'])
  for (const id of ['wav', 'surround', 'contribution']) {
    assert.ok(preset(id).stages.includes('wavRead'))
    assert.ok(!preset(id).stages.includes('encode'))
  }

  const remux = preset('remux')
  assert.deepEqual(remux.stages, ['sourceMp4', 'sourceDemux', 'mux'])
  assert.match(inspectUniverseStage(remux, 'mux').input, /stable payload identity A/)
  assert.equal(inspectUniverseStage(remux, 'sourceDemux').output, inspectUniverseStage(remux, 'mux').input)
  const transcode = preset('transcode')
  assert.deepEqual(transcode.stages, ['sourceMp4', 'sourceDemux', 'decode', 'process', 'encode', 'mux'])
  assert.match(inspectUniverseStage(transcode, 'sourceDemux').output, /source unit A/)
  assert.match(inspectUniverseStage(transcode, 'encode').output, /new unit B/)
  assert.equal(inspectUniverseStage(transcode, 'encode').output, inspectUniverseStage(transcode, 'mux').input)

  for (const path of universePresets) {
    assert.equal(new Set(path.stages).size, path.stages.length)
    for (const stage of path.stages) {
      const { input, output, algorithm, failure, responsibility } = inspectUniverseStage(path, stage)
      assert.ok(input && output && algorithm && failure && responsibility, `${path.id}/${stage}`)
    }
  }
})

test('search supports section keywords, title ranking, and later glossary and formula destinations', () => {
  const extra = [
    { kind: 'Glossary', title: 'Access unit', chapterSlug: 'glossary', anchor: 'access-unit', keywords: ['coded audio block'] },
    { kind: 'Formula', title: 'PCM data rate', chapterSlug: 'audio-mathematics', anchor: 'pcm-rate', keywords: ['PCM bitrate'] },
  ]
  const index = buildAudioSearchIndex(audioChapters, extra)
  assert.equal(searchAudioReference(index, 'aac dash microphone')[0].anchor, 'pipeline')
  assert.equal(searchAudioReference(index, 'aac dash')[0].anchor, 'segment-alignment')
  assert.equal(searchAudioReference(index, 'audio universe')[0].kind, 'Chapter')
  assert.equal(searchAudioReference(index, 'coded audio block')[0].kind, 'Glossary')
  assert.equal(searchAudioReference(index, 'pcm data')[0].kind, 'Formula')
  assert.deepEqual(searchAudioReference(index, ' (#) '), [])
  assert.deepEqual(searchAudioReference(index, 'zz unmatched'), [])
  assert.equal(audioChapterHref('the-audio-universe', 'worked-example'), '/audio/the-audio-universe#worked-example')
})

test('adjacent chapter destinations follow the published curriculum and stop at its ends', () => {
  const first = audioChapters[0]
  const middle = { slug: 'fixture-two', title: 'Second chapter', summary: '', sections: [] }
  const last = { slug: 'fixture-three', title: 'Third chapter', summary: '', sections: [] }
  const curriculum = [first, middle, last]
  assert.deepEqual(audioChapterNeighbors(curriculum, first.slug), { chapter: first, previous: undefined, next: middle })
  assert.deepEqual(audioChapterNeighbors(curriculum, middle.slug), { chapter: middle, previous: first, next: last })
  assert.deepEqual(audioChapterNeighbors(curriculum, last.slug), { chapter: last, previous: middle, next: undefined })
  assert.equal(audioChapterNeighbors(curriculum, 'missing'), undefined)
})
