import type { CodecSourceId } from './audioCodecSources.ts'

export const codecFamilies = {
  'linear-pcm': 'Uncompressed PCM',
  predictive: 'Waveform and predictive coding',
  perceptual: 'Perceptual coding',
  lossless: 'Lossless compression',
  immersive: 'Immersive extension or format',
} as const

export const codecFields = {
  standard: 'Standard and history',
  method: 'Family and coding method',
  profiles: 'Profiles and variants',
  rates: 'Sample rates',
  channels: 'Channels and layout',
  frames: 'Frame size and duration',
  packets: 'Packets and decoder configuration',
  applications: 'Applications',
  delay: 'Codec and buffering delay',
  bitrate: 'Payload bitrate',
  access: 'Random access and preroll',
  loss: 'Errors and packet loss',
  mapping: 'Mapping and signaling',
  streaming: 'Streaming and transport',
  deployment: 'Implementation and deployment',
  licensing: 'Licensing',
  tradeoffs: 'Tradeoffs',
} as const

export const codecScenarios = {
  'browser-streaming': { label: 'Browser streaming', condition: 'Check the exact MIME type, codec configuration, and playback API on the target browser.' },
  'live-broadcast': { label: 'Live broadcast', condition: 'Match the service profile, receiver requirements, and carriage rules.' },
  'interactive-communication': { label: 'Interactive communication', condition: 'Check what both endpoints negotiate and budget packet overhead and jitter.' },
  archival: { label: 'Archival', condition: 'Preserve the original PCM and capture channel labels and descriptive metadata.' },
  'multichannel-contribution': { label: 'Multichannel contribution', condition: 'Agree on channel order, track mapping, and whether the receiver needs PCM or scene information.' },
  'low-latency': { label: 'Low latency', condition: 'Budget frame collection, codec lookahead, packetization, transport, and playout separately.' },
  'bandwidth-constrained': { label: 'Bandwidth constraints', condition: 'Compare the full on-wire rate and assess quality with representative material.' },
} as const

export type CodecScenario = keyof typeof codecScenarios
export type CodecFamily = keyof typeof codecFamilies
export type CodecFieldName = keyof typeof codecFields

export type CodecEvidence = 'Specification' | 'Example' | 'Deployment' | 'Implementation' | 'Licensing source' | 'Engineering inference' | 'Not applicable'

export type CodecField = Readonly<{
  evidence: CodecEvidence
  text: string
  sources: readonly [CodecSourceId, ...CodecSourceId[]]
}>

export type CodecEntry = Readonly<{
  family: CodecFamily
  fields: Readonly<Record<CodecFieldName, CodecField>>
  scenarios: Readonly<Partial<Record<CodecScenario, CodecField>>>
}>

function evidence(kind: CodecEvidence) {
  return (text: string, ...sources: CodecField['sources']): CodecField => ({ evidence: kind, text, sources })
}

export const spec = evidence('Specification')
export const example = evidence('Example')
export const deployment = evidence('Deployment')
export const implementation = evidence('Implementation')
export const license = evidence('Licensing source')
export const inference = evidence('Engineering inference')
export const inapplicable = evidence('Not applicable')
