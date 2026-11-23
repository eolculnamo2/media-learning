import { pcmMemory } from './pcmMemory.ts'

export const ffmpegAudioCommand = 'ffmpeg -i input.mp4 -af volume=0.5 -ar 48000 -c:a aac output.m4a'
export const ffmpegFrameFormats = ['fltp', 'flt', 's16p', 's16'] as const
export type FFmpegFrameFormat = typeof ffmpegFrameFormats[number]

/** Explicit 32-byte alignment in get_audio_buffer from FFmpeg n9.1. Addresses are allocation-relative. */
export function ffmpegAudioFrameMemory(format: FFmpegFrameFormat, channels: number, samples: number) {
  if (!ffmpegFrameFormats.includes(format)) throw new RangeError('Unknown audio sample format')
  if (!Number.isInteger(channels) || channels < 1 || channels > 32) throw new RangeError('Choose 1–32 channels')
  if (!Number.isInteger(samples) || samples < 1 || samples > 65536) throw new RangeError('Choose 1–65536 samples per channel')
  const align = 32n
  const memory = pcmMemory({
    layout: format.endsWith('p') ? 'planar' : 'packed', backing: 'per-plane-buffer', channels,
    frames: BigInt(samples), format: format.startsWith('flt') ? { kind: 'float', storageBits: 32 } : { kind: 'signed', storageBits: 16, validBits: 16 },
    baseByte: 0n, alignmentBytes: align,
  })
  const { planeCount, planeBytes } = memory
  return {
    ...memory,
    allocatedBytes: BigInt(planeCount) * (planeBytes + align),
    extendedBufCount: Math.max(0, planeCount - 8),
    planes: Array.from({ length: planeCount }, (_, plane) => ({
      lookup: `extended_data[${plane}]`,
      alias: plane < 8 ? `data[${plane}]` : undefined,
      reference: plane < 8 ? `buf[${plane}]` : `extended_buf[${plane - 8}]`,
    })),
  }
}

// Fixture observations and commands are recorded in docs/ffmpeg-audio-trace.md.
const audioPacketGrid = 1024
export const ffmpegAudioRateCases = {
  44100: { rate: 44100, sinkPts: [0, 1024, 2048, 3072, 4096, 5120, 6144], duration: 7056, converter: false },
  48000: { rate: 48000, sinkPts: [0, 1098, 2212, 3327, 4441, 5556, 6670, 7663], duration: 7680, converter: true },
} as const
export type FFmpegAudioRate = keyof typeof ffmpegAudioRateCases

/** Derive contiguous sink block counts from observed PTS and model the queue's audio frame regrouping. */
export function ffmpegAudioFilterTrace(rate: FFmpegAudioRate) {
  const config = ffmpegAudioRateCases[rate]
  if (!config) throw new RangeError('Choose a recorded sample rate')
  let queued = 0
  let nextPts = 0
  const events = config.sinkPts.map((pts, index) => {
    const samples = (config.sinkPts[index + 1] ?? config.duration) - pts
    queued += samples
    const submissions: { pts: number; samples: number }[] = []
    while (queued >= audioPacketGrid) {
      submissions.push({ pts: nextPts, samples: audioPacketGrid })
      queued -= audioPacketGrid
      nextPts += audioPacketGrid
    }
    return {
      name: config.converter && index === config.sinkPts.length - 1 ? 'Drain resampler' : `Sink block ${index + 1}`,
      arrival: { pts, samples },
      submissions,
      queued,
    }
  })
  return [
    { name: 'Negotiate', arrival: undefined, submissions: [], queued: 0 },
    ...events,
    { name: 'Drain queue', arrival: undefined, submissions: [{ pts: nextPts, samples: queued }], queued: 0 },
    { name: 'Drain encoder', arrival: undefined, submissions: [], queued: 0 },
  ]
}
