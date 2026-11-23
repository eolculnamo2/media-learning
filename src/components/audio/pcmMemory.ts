import { bytesPerSample, byteSize, channelCount, sampleFrameCount, sampleIndex } from './pcmModel.ts'
import type { ByteSize, SampleFormat } from './pcmModel.ts'

export type PcmMemoryLayout = 'packed' | 'planar'
export type PcmMemoryBacking = 'shared-buffer' | 'per-plane-buffer'

export interface PcmMemoryConfig {
  readonly layout: PcmMemoryLayout
  readonly backing: PcmMemoryBacking
  readonly channels: number
  readonly frames: bigint
  readonly format: SampleFormat
  readonly alignmentBytes: bigint
  /** Starting byte offset in a single shared allocation or in each independent allocation. */
  readonly baseByte: bigint
}

export interface PcmPlanePointer {
  readonly plane: number
  readonly allocationId: number
  readonly byteOffset: ByteSize
  readonly payloadBytes: ByteSize
  readonly paddingBytes: ByteSize
  readonly planeBytes: ByteSize
}

export function pcmMemory(config: PcmMemoryConfig) {
  const { layout, backing, format, alignmentBytes } = config
  if (layout !== 'packed' && layout !== 'planar') throw new RangeError('Unknown PCM memory layout')
  if (backing !== 'shared-buffer' && backing !== 'per-plane-buffer') throw new RangeError('Unknown PCM backing type')
  const channels = channelCount(config.channels)
  const frames = sampleFrameCount(config.frames)
  const storageBytes = bytesPerSample(format)
  if (typeof alignmentBytes !== 'bigint' || alignmentBytes < 1n || (alignmentBytes & (alignmentBytes - 1n)) !== 0n) {
    throw new RangeError('Alignment must be a positive power of two in bytes')
  }
  const baseByte = byteSize(config.baseByte)
  if (baseByte % alignmentBytes !== 0n) throw new RangeError('Base byte offset must satisfy alignment')
  const planeCount = layout === 'packed' ? 1 : channels
  const frameStride = byteSize(layout === 'packed' ? storageBytes * BigInt(channels) : storageBytes)
  const planePayload = byteSize(frames * frameStride)
  const planeBytes = byteSize((planePayload + alignmentBytes - 1n) / alignmentBytes * alignmentBytes)
  const paddingBytes = byteSize(planeBytes - planePayload)

  function planePointer(plane: number): PcmPlanePointer {
    if (!Number.isInteger(plane) || plane < 0 || plane >= planeCount) throw new RangeError('Plane index must be inside the buffer')
    const shared = backing === 'shared-buffer'
    return {
      plane, allocationId: shared ? 0 : plane,
      byteOffset: byteSize(shared ? baseByte + BigInt(plane) * planeBytes : baseByte),
      payloadBytes: planePayload, planeBytes, paddingBytes,
    }
  }

  function address(frameIndex: bigint, channelIndex: number) {
    const frame = sampleIndex(frameIndex)
    if (frame >= frames) throw new RangeError('Frame index must be inside the buffer')
    if (!Number.isInteger(channelIndex) || channelIndex < 0 || channelIndex >= channels) throw new RangeError('Channel index must be inside the buffer')
    const pointer = planePointer(layout === 'packed' ? 0 : channelIndex)
    const channelOffset = layout === 'packed' ? BigInt(channelIndex) * storageBytes : 0n
    const planeOffset = byteSize(frame * frameStride + channelOffset)
    const startByte = byteSize(pointer.byteOffset + planeOffset)
    return { pointer, planeOffset, startByte, endByte: byteSize(startByte + storageBytes) }
  }

  return {
    planePointer, address, planeCount, frameStride, storageBytes, planeBytes, planePayload, paddingBytes,
    allocationCount: backing === 'shared-buffer' ? 1 : planeCount,
    payloadBytes: byteSize(planePayload * BigInt(planeCount)),
    reservedBytes: byteSize(planeBytes * BigInt(planeCount)),
  }
}
