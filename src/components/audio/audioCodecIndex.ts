import type { AudioSearchRecord } from './referenceIndex.ts'

export const audioCodecSlug = 'audio-codec-encyclopedia'

export const audioCodecCatalog = {
  pcm: ['Linear PCM', 'LPCM', 'WAV', 'WAVEFORMATEXTENSIBLE', 'uncompressed'],
  g711: ['G.711', 'PCMA', 'PCMU', 'A-law', 'μ-law', 'mu-law'],
  g722: ['G.722', 'subband ADPCM', 'wideband speech'],
  adpcm: ['ADPCM', 'G.726', 'DVI4', 'IMA WAV'],
  mp3: ['MP3', 'MPEG Audio Layer III'],
  mp2: ['MP2', 'MPEG Audio Layer II'],
  'aac-lc': ['AAC-LC', 'Low Complexity', 'mp4a.40.2'],
  'he-aac-v1': ['HE-AAC v1', 'AAC+', 'SBR', 'mp4a.40.5'],
  'he-aac-v2': ['HE-AAC v2', 'Parametric Stereo', 'PS', 'mp4a.40.29'],
  'aac-ld': ['AAC-LD', 'Low Delay AAC', 'AOT 23'],
  'aac-eld': ['AAC-ELD', 'Enhanced Low Delay AAC', 'AOT 39'],
  'xhe-aac': ['xHE-AAC / USAC', 'Unified Speech and Audio Coding', 'mp4a.40.42'],
  opus: ['Opus', 'SILK', 'CELT', 'WebRTC'],
  vorbis: ['Vorbis', 'Ogg', 'WebM'],
  flac: ['FLAC', 'Free Lossless Audio Codec'],
  alac: ['ALAC', 'Apple Lossless', 'magic cookie'],
  'ac-3': ['AC-3', 'Dolby Digital', 'ac-3'],
  'e-ac-3': ['E-AC-3', 'Dolby Digital Plus', 'ec-3'],
  'ac-4': ['AC-4', 'Dolby AC-4', 'ATSC 3.0'],
  'mpeg-h': ['MPEG-H 3D Audio', 'MHAS', 'mha1', 'mhm1'],
  lc3: ['LC3', 'LE Audio', 'Low Complexity Communication Codec'],
  'e-ac-3-joc': ['E-AC-3 JOC', 'Joint Object Coding', 'OAMD', 'Dolby Atmos'],
  'truehd-atmos': ['TrueHD with Atmos', 'MLP', 'Dolby Atmos', 'Blu-ray'],
  'opus-ambisonics': ['Opus ambisonics', 'RFC 8486', 'mapping family 2', 'mapping family 3', 'ACN', 'SN3D'],
  iamf: ['IAMF', 'Immersive Audio Model and Formats', 'OBU', 'AOM'],
} as const

export type AudioCodecId = keyof typeof audioCodecCatalog

export function audioCodecAnchor(id: AudioCodecId) {
  return `codec-${id}`
}

export const audioCodecIds = Object.keys(audioCodecCatalog) as AudioCodecId[]

export const audioCodecSearchRecords = audioCodecIds.map((id): AudioSearchRecord => ({
  kind: 'Codec',
  title: audioCodecCatalog[id][0],
  context: 'Audio Codec Encyclopedia',
  chapterSlug: audioCodecSlug,
  anchor: audioCodecAnchor(id),
  keywords: audioCodecCatalog[id].slice(1),
}))
