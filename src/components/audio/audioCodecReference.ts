import { audioCodecAac } from './audioCodecAac.ts'
import { audioCodecWaveforms } from './audioCodecWaveforms.ts'
import { audioCodecTransports } from './audioCodecTransports.ts'
import { audioCodecImmersive } from './audioCodecImmersive.ts'
import { audioCodecCatalog, audioCodecIds } from './audioCodecIndex.ts'
import type { AudioCodecId } from './audioCodecIndex.ts'
import { codecFamilies, codecScenarios } from './audioCodecTypes.ts'
import type { CodecEntry, CodecFamily, CodecScenario } from './audioCodecTypes.ts'
import { audioSearchTermMatches, audioSearchTerms } from './referenceIndex.ts'

export const audioCodecEntries: Readonly<Record<AudioCodecId, CodecEntry>> = {
  ...audioCodecWaveforms,
  ...audioCodecAac,
  ...audioCodecTransports,
  ...audioCodecImmersive,
}

const codecTerms = Object.fromEntries(audioCodecIds.map((id) => {
  const { family, fields, scenarios } = audioCodecEntries[id]
  return [id, audioSearchTerms([
    id,
    ...audioCodecCatalog[id],
    codecFamilies[family],
    ...Object.values(fields).map(({ text }) => text),
    ...Object.keys(scenarios).map((scenario) => codecScenarios[scenario as CodecScenario].label),
  ].join(' '))]
})) as Record<AudioCodecId, string[]>

export function filterAudioCodecs(query: string, scenario?: CodecScenario, family?: CodecFamily): AudioCodecId[] {
  const terms = audioSearchTerms(query)
  return audioCodecIds.filter((id) => {
    const entry = audioCodecEntries[id]
    return (!scenario || !!entry.scenarios[scenario])
      && (!family || entry.family === family)
      && terms.every((term) => codecTerms[id].some((word) => audioSearchTermMatches(word, term)))
  })
}

export function codecComparisonPair(candidates: readonly AudioCodecId[], selected: readonly [AudioCodecId, AudioCodecId]) {
  const left = candidates.includes(selected[0]) ? selected[0] : candidates[0]
  const right = candidates.includes(selected[1]) && selected[1] !== left
    ? selected[1]
    : candidates.find((id) => id !== left)
  return [left, right] as const
}
