import { throughputFormats } from './audioPerformanceModel.ts'
import { speakerLayouts } from './channelModel.ts'
import type { PcmMemoryLayout } from './pcmMemory.ts'
import { videoClockRates } from './audioTimingModel.ts'
import type { VideoClockRate } from './audioTimingModel.ts'

export const workbenchLayouts = {
  mono: { label: 'Mono (1)', order: ['FC'] },
  stereo: { label: 'Stereo (2)', order: speakerLayouts.waveStereo.order },
  surround: { label: '5.1 side (6)', order: speakerLayouts.waveSide51.order },
  eight: { label: '7.1 (8)', order: speakerLayouts.wave71.order },
  contribution: { label: 'Discrete contribution (16)', order: Array.from({ length: 16 }, (_, channel) => `Ch ${channel + 1}`) },
}

export const workbenchCodecs = {
  aac: { label: 'AAC-LC model', entry: 'mp4a', units: { 960: '960 samples', 1024: '1024 samples' } },
  opus: { label: 'Opus model', entry: 'Opus', units: { 120: '2.5 ms', 240: '5 ms', 480: '10 ms', 960: '20 ms', 1920: '40 ms', 2880: '60 ms' } },
  pcm: { label: 'PCM blocks', entry: 'ipcm', units: { 128: '128 frames', 256: '256 frames', 480: '480 frames', 1024: '1024 frames' } },
}

export const workbenchSignals = {
  sine: '1 kHz sine',
  music: 'Three-tone mixture',
  impulse: 'Periodic impulses',
} as const

export interface WorkbenchConfig {
  rateHz: number
  layout: keyof typeof workbenchLayouts
  memory: PcmMemoryLayout
  format: keyof typeof throughputFormats
  signal: keyof typeof workbenchSignals
  durationMs: number
  codec: keyof typeof workbenchCodecs
  unitFrames: number
  kbps: number
  timescale: number
  segmentMs: number
  delay: number
  padding: number
  driftPpm: number
  deviceFrames: number
  videoRate: VideoClockRate
  clips: 1 | 2
}

const stereoAac: WorkbenchConfig = {
  rateHz: 48000, layout: 'stereo', memory: 'packed', format: 's16', signal: 'sine', durationMs: 6200,
  codec: 'aac', unitFrames: 1024, kbps: 128, timescale: 48000, segmentMs: 2000,
  delay: 1024, padding: 0, driftPpm: 0, deviceFrames: 960, videoRate: '30', clips: 1,
}

export const workbenchPresets = {
  aac: { title: '48 kHz stereo AAC-LC', config: stereoAac },
  music: { title: '44.1 kHz stereo music', config: { ...stereoAac, rateHz: 44100, timescale: 90000, format: 's24', signal: 'music', kbps: 192 } },
  opus: { title: '20 ms Opus', config: { ...stereoAac, codec: 'opus', unitFrames: 960, kbps: 96, delay: 312, memory: 'planar' } },
  pcm: { title: '96 kHz multichannel PCM', config: { ...stereoAac, codec: 'pcm', unitFrames: 256, layout: 'eight', rateHz: 96000, timescale: 96000, format: 's24', delay: 0, deviceFrames: 1920 } },
  contribution: { title: '16-channel contribution', config: { ...stereoAac, codec: 'pcm', unitFrames: 128, layout: 'contribution', rateHz: 96000, timescale: 96000, memory: 'planar', format: 'f32', signal: 'impulse', delay: 0 } },
  surround: { title: '5.1 playback', config: { ...stereoAac, layout: 'surround', memory: 'planar', format: 'f32', kbps: 384, deviceFrames: 2880 } },
  drift: { title: 'Live drift', config: { ...stereoAac, driftPpm: 100, durationMs: 600000, segmentMs: 1000 } },
  fmp4: { title: 'AAC plus 59.94 fps fMP4', config: { ...stereoAac, videoRate: '60000/1001', timescale: 90000 } },
  trim: { title: 'Independently trimmed clips', config: { ...stereoAac, clips: 2, durationMs: 213, padding: 187, signal: 'music' } },
} as const satisfies Record<string, { title: string; config: WorkbenchConfig }>

export const workbenchNumericBounds = {
  durationMs: [10, 3600000], kbps: [8, 4096], timescale: [1, 1_000_000],
  segmentMs: [50, 30000], delay: [0, 65536], padding: [0, 65536],
  driftPpm: [-1000, 1000], deviceFrames: [128, 65536],
} as const

export const workbenchRates = [8000, 16000, 24000, 32000, 44100, 48000, 88200, 96000, 192000] as const

export function validateWorkbenchConfig(config: WorkbenchConfig) {
  const { rateHz, codec, layout, unitFrames, memory, format, signal, clips } = config
  if (!(workbenchRates as readonly number[]).includes(rateHz)
    || !Object.hasOwn(workbenchCodecs, codec) || !Object.hasOwn(workbenchLayouts, layout)
    || !Object.hasOwn(throughputFormats, format) || !Object.hasOwn(workbenchSignals, signal)
    || !Object.hasOwn(videoClockRates, config.videoRate)
    || (memory !== 'packed' && memory !== 'planar') || (clips !== 1 && clips !== 2)) {
    throw new RangeError('Choose a supported rate, layout, format, signal, codec and clip count.')
  }
  if (!Object.hasOwn(workbenchCodecs[codec].units, unitFrames)) throw new RangeError('Choose a frame size for this codec.')
  if (codec === 'opus' && rateHz !== 48000) throw new RangeError('The Opus path uses a 48 kHz PCM and timestamp grid.')
  if (codec === 'aac' && rateHz === 192000) throw new RangeError('Choose an AAC-LC core rate up to 96 kHz for this model.')
  if (codec !== 'pcm' && layout === 'contribution') throw new RangeError('The discrete 16-channel mapping is modeled with PCM blocks.')
  for (const field of Object.keys(workbenchNumericBounds) as Array<keyof typeof workbenchNumericBounds>) {
    const [min, max] = workbenchNumericBounds[field]
    if (!Number.isInteger(config[field]) || config[field] < min || config[field] > max) {
      throw new RangeError(`${field} must be a whole number from ${min} through ${max}.`)
    }
  }
}

export const workbenchViews = [
  { id: 'waveform', label: 'Waveform' },
  { id: 'pcm', label: 'PCM values' },
  { id: 'memory', label: 'Channel memory' },
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'frames', label: 'Codec frames' },
  { id: 'units', label: 'Access units' },
  { id: 'tables', label: 'Sample tables' },
  { id: 'segments', label: 'Fragments and segments' },
  { id: 'timestamps', label: 'A/V timestamps' },
  { id: 'trim', label: 'Decoded and presented timeline' },
  { id: 'playback', label: 'Playback occupancy' },
  { id: 'latency', label: 'Latency budget' },
] as const

export type WorkbenchView = typeof workbenchViews[number]['id']
