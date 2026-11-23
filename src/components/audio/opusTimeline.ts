import { OPUS_MAX_PACKET_TICKS } from './opusPacket.ts'

export const OPUS_SEEK_PREROLL_TICKS = 3_840n
const MAX_OGG_GRANULE = (1n << 63n) - 1n
export interface OpusAudioPageTiming {
  granule: bigint
  eos: boolean
  packetTicks: readonly number[]
}

/** Timing for contiguous audio pages with completed packets. Counts are at 48 kHz per channel. */
export function opusGranuleTimeline(pages: readonly OpusAudioPageTiming[], preSkip: bigint) {
  if (!pages.length || preSkip < 0n || preSkip > 65_535n) throw new RangeError('Expected audio pages and a 16-bit pre-skip')
  let initialGranule = 0n
  let decodedEnd = 0n
  let presentedEnd = 0n
  let finalPacketTicks = 0n
  const packets: { start: bigint; end: bigint }[] = []
  pages.forEach(({ granule, eos, packetTicks }, index) => {
    if (eos && index !== pages.length - 1) throw new RangeError('EOS precedes another audio page')
    if (granule < 0n || granule > MAX_OGG_GRANULE || !packetTicks.length) throw new RangeError('Expected a nonnegative audio page granule and completed packets')
    let pageTicks = 0n
    for (const ticks of packetTicks) {
      if (!Number.isInteger(ticks) || ticks < 120 || ticks > OPUS_MAX_PACKET_TICKS || ticks % 120) {
        throw new RangeError('Invalid packet duration in 48 kHz ticks')
      }
      pageTicks += BigInt(ticks)
    }
    if (index === 0) {
      if (granule < pageTicks && !eos) throw new RangeError('First audio granule precedes the amount of decoded audio')
      if (eos && granule < preSkip) throw new RangeError('First-and-final audio granule is below pre-skip')
      initialGranule = granule < pageTicks ? 0n : granule - pageTicks
      decodedEnd = initialGranule
    }
    if (eos ? granule < decodedEnd || granule > decodedEnd + pageTicks : granule !== decodedEnd + pageTicks) {
      throw new RangeError('Audio page granule disagrees with completed packet durations')
    }
    for (const ticks of packetTicks) {
      finalPacketTicks = BigInt(ticks)
      packets.push({ start: decodedEnd, end: decodedEnd + finalPacketTicks })
      decodedEnd += finalPacketTicks
    }
    presentedEnd = granule
  })

  const firstPlayableGranule = initialGranule + preSkip
  if (pages.at(-1)?.eos && presentedEnd < firstPlayableGranule) throw new RangeError('EOS falls inside initial pre-skip')
  const presentedTicks = presentedEnd > firstPlayableGranule ? presentedEnd - firstPlayableGranule : 0n
  const endTrim = decodedEnd - presentedEnd
  return {
    initialGranule, decodedEnd, firstPlayableGranule, presentedEnd, packets, presentedTicks, endTrim,
    trimsPastFinalPacket: endTrim > finalPacketTicks,
    initialPcmPosition: initialGranule,
    endPcmPosition: presentedEnd - preSkip,
  }
}

type OpusGranuleTimeline = ReturnType<typeof opusGranuleTimeline>

/** A seek chooses an existing packet boundary at or before the requested pre-roll point. */
export function opusSeekPlan(timeline: OpusGranuleTimeline, targetPcmPosition: bigint) {
  if (!timeline.presentedTicks || targetPcmPosition < timeline.initialPcmPosition || targetPcmPosition >= timeline.endPcmPosition) {
    throw new RangeError('Seek target must be inside the presented PCM interval')
  }
  const targetGranule = timeline.firstPlayableGranule + targetPcmPosition - timeline.initialPcmPosition
  const prerollGranule = targetGranule - OPUS_SEEK_PREROLL_TICKS
  const useStreamStart = prerollGranule <= timeline.firstPlayableGranule
  const packetIndex = useStreamStart ? 0 : timeline.packets.findLastIndex((packet) => packet.start <= prerollGranule)
  const decodeStart = timeline.packets[packetIndex].start
  return { packetIndex, decodeStart, targetGranule, discardTicks: targetGranule - decodeStart, useStreamStart }
}

export type OpusArrival = 'received' | 'lost' | 'dtx'

/** Illustrative RTP with a fixed packet interval, no jitter, and optional redundancy for the previous lost interval. */
export function opusLossTrace(arrivals: readonly OpusArrival[], fecAvailable: boolean, lookaheadPackets: 0 | 1) {
  let sequence = 1000
  return arrivals.map((arrival, index) => {
    const recovery = arrival === 'received' ? 'Original' : arrival === 'dtx' ? 'Comfort noise'
      : fecAvailable && lookaheadPackets && arrivals[index + 1] === 'received' ? 'FEC' : 'PLC'
    return {
      arrival, index, timestamp: index * 960, sequence: arrival === 'dtx' ? null : sequence++,
      recovery, recoveredFrom: recovery === 'FEC' ? index + 1 : null,
    }
  })
}
