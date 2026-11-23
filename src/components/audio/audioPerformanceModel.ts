import { channelCount, pcmMetrics, sampleFrameCount, sampleRateHz } from './pcmModel.ts'
import type { SampleFormat } from './pcmModel.ts'

export const latencyStages = [
  { id: 'captureUs', title: 'Capture', short: 'Capture', kind: 'wait' },
  { id: 'frames', title: 'Frame accumulation', short: 'Frames', kind: 'wait' },
  { id: 'lookaheadUs', title: 'Algorithmic lookahead', short: 'Lookahead', kind: 'wait' },
  { id: 'processingUs', title: 'Processing', short: 'Process', kind: 'worker' },
  { id: 'networkUs', title: 'Network transit', short: 'Network', kind: 'wait' },
  { id: 'jitterUs', title: 'Jitter buffer', short: 'Jitter', kind: 'wait' },
  { id: 'decodeUs', title: 'Decode', short: 'Decode', kind: 'worker' },
  { id: 'playbackUs', title: 'Playback queue', short: 'Playback', kind: 'wait' },
  { id: 'deviceUs', title: 'Device', short: 'Device', kind: 'wait' },
] as const

export type LatencyConfig = Record<Exclude<typeof latencyStages[number]['id'], 'frames'>, number> & {
  rateHz: number
  frames: number
}

export const latencyDefaults: LatencyConfig = {
  rateHz: 48_000, frames: 480, captureUs: 2_000, lookaheadUs: 5_000, processingUs: 4_000,
  networkUs: 15_000, jitterUs: 20_000, decodeUs: 2_000, playbackUs: 10_000, deviceUs: 5_000,
}

function integer(value: number, minimum: number, maximum: number, name: string) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${name} must be an integer from ${minimum} through ${maximum}`)
  }
  return BigInt(value)
}

export function latencyBudget(config: LatencyConfig) {
  const rate = integer(config.rateHz, 1, 768_000, 'Sample rate')
  const blockTicks = integer(config.frames, 1, 65_536, 'Block size') * 1_000_000n
  const ticksPerSecond = rate * 1_000_000n
  const stageDurations = latencyStages.map((stage) => stage.id === 'frames'
    ? blockTicks
    : integer(config[stage.id], 0, 1_000_000, stage.title) * rate)

  const serialTicks = stageDurations.reduce((total, value) => total + value, 0n)
  const pipelineTicks = latencyStages.reduce((cycle, stage, index) =>
    stage.kind === 'worker' && stageDurations[index] > cycle ? stageDurations[index] : cycle, blockTicks)

  function schedule(overlap: boolean) {
    const workerReady = latencyStages.map(() => 0n)
    let previousFinish = 0n
    return Array.from({ length: 3 }, (_, block) => {
      const sourceTick = BigInt(block) * blockTicks
      let cursor = !overlap && previousFinish > sourceTick ? previousFinish : sourceTick
      const intervals = latencyStages.map((stage, index) => {
        const ready = workerReady[index]
        const queuedTicks = overlap && stage.kind === 'worker' && ready > cursor ? ready - cursor : 0n
        const startTick = cursor + queuedTicks
        cursor = startTick + stageDurations[index]
        workerReady[index] = cursor
        return { id: stage.id, startTick, endTick: cursor, queuedTicks }
      })
      previousFinish = cursor
      return { sourceTick, finishTick: cursor, intervals }
    })
  }

  return { ticksPerSecond, blockTicks, serialTicks, pipelineTicks, serial: schedule(false), pipeline: schedule(true) }
}

export const throughputFormats = {
  s16: { title: 'Signed 16-bit', format: { kind: 'signed', storageBits: 16, validBits: 16 } },
  s24: { title: 'Packed 24-bit words', format: { kind: 'signed', storageBits: 24, validBits: 24 } },
  s24in32: { title: '24 valid bits in 32-bit words', format: { kind: 'signed', storageBits: 32, validBits: 24 } },
  f32: { title: 'Float32', format: { kind: 'float', storageBits: 32 } },
  f64: { title: 'Float64', format: { kind: 'float', storageBits: 64 } },
} as const satisfies Record<string, { title: string; format: SampleFormat }>

export type ThroughputConfig = {
  format: keyof typeof throughputFormats
  rateHz: number
  channels: number
  durationMs: number
  streams: number
  stages: number
}

export const throughputPresets = {
  stereo: { format: 's16', rateHz: 48_000, channels: 2, durationMs: 1_000, streams: 1, stages: 2 },
  surround: { format: 's24in32', rateHz: 96_000, channels: 8, durationMs: 2_000, streams: 4, stages: 3 },
  dense: { format: 'f32', rateHz: 96_000, channels: 16, durationMs: 2_000, streams: 64, stages: 3 },
} as const satisfies Record<string, ThroughputConfig>

export function pcmThroughput(config: ThroughputConfig) {
  if (!Object.hasOwn(throughputFormats, config.format)) throw new RangeError('Unknown PCM storage format')
  const rate = integer(config.rateHz, 1, 768_000, 'Sample rate')
  const channels = integer(config.channels, 1, 256, 'Channels')
  const duration = integer(config.durationMs, 1, 3_600_000, 'Duration in ms')
  const streams = integer(config.streams, 1, 4096, 'Streams')
  const stages = integer(config.stages, 1, 64, 'Stages')
  const frames = rate * duration / 1_000n
  const pcm = pcmMetrics(sampleFrameCount(frames), sampleRateHz(Number(rate)), channelCount(Number(channels)), throughputFormats[config.format].format)
  const payloadBytesPerSecond = pcm.bitsPerSecond / 8n
  const allStreamsBytesPerSecond = payloadBytesPerSecond * streams
  return {
    frames,
    bytesPerFrame: pcm.bytesPerFrame,
    bufferBytes: pcm.totalBytes,
    payloadBytesPerSecond,
    allStreamsBytesPerSecond,
    residentBytes: pcm.totalBytes * streams * stages,
    trafficPerStageBytesPerSecond: 2n * allStreamsBytesPerSecond,
    trafficBytesPerSecond: 2n * allStreamsBytesPerSecond * stages,
  }
}
