import { framesToSeconds } from './audioMathModel.ts'
import { channelCount, sampleFrameCount } from './pcmModel.ts'
import type { ChannelCount, SampleFrameCount } from './pcmModel.ts'

export type AudioUnitKind =
  | 'channel-value' | 'sample-frame' | 'pcm-block' | 'codec-frame' | 'access-unit'
  | 'packet' | 'container-sample' | 'container-chunk' | 'media-segment' | 'device-buffer'

/** Zero-based identity within one stream and unit kind. Equal indices across kinds imply no mapping. */
export interface AudioUnitId<Kind extends AudioUnitKind = AudioUnitKind> {
  readonly kind: Kind
  readonly index: bigint
}

export function audioUnitId<Kind extends AudioUnitKind>(kind: Kind, index: bigint): AudioUnitId<Kind> {
  if (typeof index !== 'bigint' || index < 0n) throw new RangeError('Unit index must be a nonnegative bigint')
  return { kind, index }
}

interface AudioUnitChildren {
  'pcm-block': 'sample-frame'
  'sample-frame': 'channel-value'
  'access-unit': 'codec-frame'
  'packet': 'access-unit'
  'container-chunk': 'container-sample'
  'media-segment': 'container-sample'
}

export type AudioUnitRelationship = {
  [Parent in keyof AudioUnitChildren]: {
    readonly kind: 'contains'
    readonly parent: AudioUnitId<Parent>
    readonly firstChild: AudioUnitId<AudioUnitChildren[Parent]>
    readonly count: bigint
  }
}[keyof AudioUnitChildren] | {
  readonly kind: 'maps-to'
  readonly from: AudioUnitId<'packet'>
  readonly to: AudioUnitId<'container-sample'>
}

export const opusFrameQuarterMilliseconds = [10, 20, 40, 80, 160, 240] as const
export const codecRates = { aac: [44100, 48000], opus: [8000, 12000, 16000, 24000, 48000] } as const
export const packagingLabels = { 'mp4-file': 'Unfragmented MP4', 'mp4-segment': 'Fragmented MP4 · MSE segment', 'opus-rtp': 'RTP · Opus payload' } as const

export type AudioPackaging = keyof typeof packagingLabels
export type AudioHierarchyConfig = {
  readonly rateHz: number
  readonly channels: number
} & (
  | { readonly codec: 'aac'; readonly packaging: Exclude<AudioPackaging, 'opus-rtp'> }
  | {
    readonly codec: 'opus'
    readonly packaging: AudioPackaging
    readonly durationQuarterMs: typeof opusFrameQuarterMilliseconds[number]
    readonly framesPerPacket: number
  }
)

export const audioUnitLabels: Record<AudioUnitKind, string> = {
  'channel-value': 'Scalar channel value',
  'sample-frame': 'Sample frame',
  'pcm-block': 'Capture PCM block',
  'codec-frame': 'Codec frame',
  'access-unit': 'Access unit',
  packet: 'Packet',
  'container-sample': 'Container sample',
  'container-chunk': 'Container chunk',
  'media-segment': 'Media segment',
  'device-buffer': 'Device buffer',
}

export const captureFrames = sampleFrameCount(256)
const deviceFrames = sampleFrameCount(512)
const samplesPerChunk = 4n
const samplesPerSegment = 12n

export function audioHierarchy(config: AudioHierarchyConfig) {
  const { codec, rateHz, packaging } = config
  const channels: ChannelCount = channelCount(config.channels)
  if (!Object.hasOwn(packagingLabels, packaging)) throw new RangeError('Unknown audio packaging')
  if (codec !== 'aac' && codec !== 'opus') throw new RangeError('Unknown audio codec')
  if (packaging === 'opus-rtp' && codec !== 'opus') throw new RangeError('RTP example requires Opus')
  const allowedRates: readonly number[] = codecRates[codec]
  if (!allowedRates.includes(rateHz)) throw new RangeError('Sample rate is outside the modeled configuration')
  if (channels > (codec === 'aac' ? 8 : 2)) throw new RangeError('Channel count is outside the modeled configuration')
  let codecFrameFrames: SampleFrameCount
  let framesPerPacket = 1n
  let rtpTimestampTicks: bigint | undefined
  if (codec === 'opus') {
    if (!opusFrameQuarterMilliseconds.includes(config.durationQuarterMs)) throw new RangeError('Unknown Opus frame duration')
    if (!Number.isInteger(config.framesPerPacket) || config.framesPerPacket < 1 || config.framesPerPacket * config.durationQuarterMs > 480) {
      throw new RangeError('An Opus packet must contain whole frames and last at most 120 ms')
    }
    framesPerPacket = BigInt(config.framesPerPacket)
    codecFrameFrames = sampleFrameCount(BigInt(rateHz) * BigInt(config.durationQuarterMs) / 4000n)
    if (packaging === 'opus-rtp') rtpTimestampTicks = 12n * BigInt(config.durationQuarterMs) * framesPerPacket
  } else {
    codecFrameFrames = sampleFrameCount(1024)
  }
  const packetFrames = sampleFrameCount(codecFrameFrames * framesPerPacket)
  const isFile = packaging === 'mp4-file'
  const isSegment = packaging === 'mp4-segment'
  const hasContainer = isFile || isSegment

  const unit = <Kind extends AudioUnitKind>(kind: Kind) => audioUnitId(kind, 0n)
  const relationships: AudioUnitRelationship[] = [
    { kind: 'contains', parent: unit('pcm-block'), firstChild: unit('sample-frame'), count: captureFrames },
    { kind: 'contains', parent: unit('sample-frame'), firstChild: unit('channel-value'), count: BigInt(channels) },
    { kind: 'contains', parent: unit('packet'), firstChild: unit('access-unit'), count: 1n },
    { kind: 'contains', parent: unit('access-unit'), firstChild: unit('codec-frame'), count: framesPerPacket },
  ]
  if (hasContainer) relationships.push({ kind: 'maps-to', from: unit('packet'), to: unit('container-sample') })
  if (isFile) relationships.push({ kind: 'contains', parent: unit('container-chunk'), firstChild: unit('container-sample'), count: samplesPerChunk })
  if (isSegment) relationships.push({ kind: 'contains', parent: unit('media-segment'), firstChild: unit('container-sample'), count: samplesPerSegment })

  const period = (frames: bigint) => framesToSeconds(frames, rateHz)
  return {
    channels, relationships, framesPerPacket, packetFrames, codecFrameFrames, captureFrames, deviceFrames, rtpTimestampTicks,
    samplesPerChunk, samplesPerSegment, isFile, isSegment, hasContainer,
    captureDuration: period(captureFrames), deviceDuration: period(deviceFrames),
    codecFrameDuration: period(codecFrameFrames), packetDuration: period(packetFrames),
    chunkDuration: isFile ? period(samplesPerChunk * packetFrames) : undefined,
    segmentDuration: isSegment ? period(samplesPerSegment * packetFrames) : undefined,
  }
}
