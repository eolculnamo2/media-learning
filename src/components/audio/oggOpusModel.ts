import type { BoundedByteReader } from './boundedByteReader.ts'
import { scanOggPages } from './oggModel.ts'
import type { OggScanResult } from './oggModel.ts'
import { readOpusHead, readOpusTags } from './opusHeaders.ts'
import { readOpusMultistream } from './opusPacket.ts'
import { opusGranuleTimeline } from './opusTimeline.ts'
import type { OpusAudioPageTiming } from './opusTimeline.ts'

export function inspectOggOpus(ogg: OggScanResult) {
  let head: ReturnType<typeof readOpusHead> | null = null
  let tags: ReturnType<typeof readOpusTags> | null = null
  const audioPackets: { packetIndex: number; durationTicks: number }[] = []
  let timing: ReturnType<typeof opusGranuleTimeline> | null = null
  let timingHasEos = false
  let detail: string | null = null
  try {
    const [headPacket, tagsPacket] = ogg.packets
    if (!headPacket) throw new RangeError('No complete OpusHead in the verified pages')
    head = readOpusHead(headPacket.bytes)
    if (headPacket.endPageIndex !== 0 || ogg.pages[0].granule !== 0n ||
      ogg.pages[0].completedPackets.length !== 1 || ogg.pages[0].lacing.at(-1) === 255) {
      throw new RangeError('OpusHead must occupy the first page alone with granule zero')
    }
    if (!tagsPacket) throw new RangeError('No complete OpusTags in the verified pages')
    tags = readOpusTags(tagsPacket.bytes)
    const tagEndPage = ogg.pages[tagsPacket.endPageIndex]
    if (tagsPacket.startPageIndex !== 1 || tagEndPage.granule !== 0n ||
      tagEndPage.completedPackets.length !== 1 || tagEndPage.lacing.at(-1) === 255) {
      throw new RangeError('OpusTags must start on the second page and end its final page with granule zero')
    }
    if (ogg.pages.slice(1, tagsPacket.endPageIndex).some((page) => page.granule !== -1n)) {
      throw new RangeError('An incomplete OpusTags page must have granule −1')
    }
    const mapping = head.mapping
    if (!mapping) throw new RangeError(`Audio framing for channel mapping family ${head.family} is unsupported`)

    const pages: OpusAudioPageTiming[] = []
    for (const page of ogg.pages.slice(tagEndPage.index + 1)) {
      if (page.calculatedCrc !== page.transmittedCrc || (page.eos && ogg.partialFragments.length)) break
      if (!page.completedPackets.length) {
        if (page.granule !== -1n) throw new RangeError('An audio page with no packet ending must have granule −1')
        continue
      }
      const packetTicks = page.completedPackets.map((packetIndex) => {
        const { durationTicks } = readOpusMultistream(ogg.packets[packetIndex].bytes, mapping.streams)
        audioPackets.push({ packetIndex, durationTicks })
        return durationTicks
      })
      pages.push({ granule: page.granule, eos: page.eos, packetTicks })
    }
    if (pages.length) {
      timing = opusGranuleTimeline(pages, BigInt(head.preSkip))
      timingHasEos = pages.at(-1)?.eos === true
    }
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error)
  }
  return { ogg, head, tags, audioPackets, timing, timingHasEos, detail }
}

export async function scanOggOpus(reader: BoundedByteReader) {
  return inspectOggOpus(await scanOggPages(reader))
}
