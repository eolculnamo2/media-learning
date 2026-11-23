import assert from 'node:assert/strict'
import test from 'node:test'
import { audioCodecIds, audioCodecSearchRecords } from '../src/components/audio/audioCodecIndex.ts'
import { audioCodecEntries, codecComparisonPair, filterAudioCodecs } from '../src/components/audio/audioCodecReference.ts'
import { audioCodecSources } from '../src/components/audio/audioCodecSources.ts'
import { codecFamilies, codecFields, codecScenarios } from '../src/components/audio/audioCodecTypes.ts'
import { audioChapters, buildAudioSearchIndex, searchAudioReference } from '../src/components/audio/referenceIndex.ts'

test('the encyclopedia indexes all required codecs and documents every field', () => {
  const expected = [
    'pcm', 'g711', 'g722', 'adpcm', 'mp3', 'mp2', 'aac-lc', 'he-aac-v1', 'he-aac-v2', 'aac-ld', 'aac-eld',
    'xhe-aac', 'opus', 'vorbis', 'flac', 'alac', 'ac-3', 'e-ac-3', 'ac-4', 'mpeg-h', 'lc3',
    'e-ac-3-joc', 'truehd-atmos', 'opus-ambisonics', 'iamf',
  ]
  assert.deepEqual(audioCodecIds, expected)
  assert.deepEqual(new Set(Object.keys(audioCodecEntries)), new Set(expected))
  assert.deepEqual(audioCodecSearchRecords.map(({ anchor }) => anchor), expected.map((id) => `codec-${id}`))

  for (const id of expected) {
    const { family, fields, scenarios } = audioCodecEntries[id]
    assert.ok(Object.hasOwn(codecFamilies, family), id)
    assert.deepEqual(new Set(Object.keys(fields)), new Set(Object.keys(codecFields)), id)
    for (const scenario of Object.keys(scenarios)) assert.ok(Object.hasOwn(codecScenarios, scenario), `${id}.${scenario}`)
    for (const [field, { evidence, text, sources }] of Object.entries({ ...fields, ...scenarios })) {
      assert.ok(evidence && text.trim() && sources.length, `${id}.${field}`)
      for (const source of sources) {
        const [title, url] = audioCodecSources[source] ?? []
        assert.ok(title?.trim() && new URL(url).protocol === 'https:', `${id}.${field}.${source}`)
      }
    }
  }
})

test('scenario filters return the documented shortlists', () => {
  const scenarios = {
    'browser-streaming': ['aac-lc', 'g722'],
    'live-broadcast': ['ac-4', 'alac'],
    'interactive-communication': ['g711', 'ac-4'],
    archival: ['flac', 'opus'],
    'multichannel-contribution': ['opus-ambisonics', 'g711'],
    'low-latency': ['aac-eld', 'mp3'],
    'bandwidth-constrained': ['lc3', 'pcm'],
  }
  assert.deepEqual(new Set(Object.keys(scenarios)), new Set(Object.keys(codecScenarios)))
  for (const [scenario, [included, excluded]] of Object.entries(scenarios)) {
    const candidates = filterAudioCodecs('', scenario)
    assert.ok(candidates.includes(included), scenario)
    assert.ok(!candidates.includes(excluded), scenario)
    assert.ok(candidates.every((id) => audioCodecEntries[id].scenarios[scenario].text.trim()), scenario)
  }
})

test('directory search intersects aliases and record text with scenario and family filters', () => {
  assert.equal(filterAudioCodecs('   ').length, 25)
  assert.deepEqual(filterAudioCodecs('  RFC-8486  '), ['opus-ambisonics'])
  assert.ok(filterAudioCodecs('AudioSpecificConfig').includes('aac-eld'))
  assert.deepEqual(filterAudioCodecs(' MAGIC cookie ', 'archival', 'lossless'), ['alac'])
  assert.deepEqual(filterAudioCodecs('', 'archival', 'lossless'), ['flac', 'alac'])
  assert.deepEqual(filterAudioCodecs(' MAGIC cookie ', 'interactive-communication', 'lossless'), [])
  assert.deepEqual(filterAudioCodecs('missing-codec-alias'), [])
})

test('dotted MP4 codec strings match complete identifiers in both search surfaces', () => {
  const index = buildAudioSearchIndex(audioChapters, audioCodecSearchRecords)
  for (const [query, id] of [['mp4a.40.2', 'aac-lc'], ['MP4A.40.42', 'xhe-aac']]) {
    assert.deepEqual(filterAudioCodecs(query), [id])
    assert.deepEqual(searchAudioReference(index, query).map(({ anchor }) => anchor), [`codec-${id}`])
  }
})

test('comparison selects distinct candidates as filters narrow the directory', () => {
  const selected = ['aac-lc', 'opus']
  assert.deepEqual(codecComparisonPair(audioCodecIds, selected), selected)
  assert.deepEqual(codecComparisonPair(['pcm', 'flac', 'alac'], selected), ['pcm', 'flac'])
  assert.deepEqual(codecComparisonPair(['flac', 'alac'], ['flac', 'flac']), ['flac', 'alac'])
  assert.deepEqual(codecComparisonPair(['alac'], selected), ['alac', undefined])
  assert.deepEqual(codecComparisonPair([], selected), [undefined, undefined])
})
