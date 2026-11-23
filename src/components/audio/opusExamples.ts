import { oggPageCrc } from './oggModel.ts'
import { makeOpusPacket } from './opusPacket.ts'

export const opusPacketExamples = [
  { label: 'Code 0 · one 20 ms frame', hex: 'F8 01 01 01' },
  { label: 'Code 1 · two equal frames', hex: 'F9 01 01 02 02' },
  { label: 'Code 2 · two unequal frames', hex: 'FA 01 01 02 02' },
  { label: 'Code 3 · three frames with padding', hex: 'FB C3 02 01 02 01 02 02 03 03 03 00 00' },
  { label: 'Malformed · seven 20 ms frames', hex: 'FB 07' },
] as const

function makeExamplePage(sequence: number, flags: number, granule: bigint, laces: number[], payload: Uint8Array) {
  const page = new Uint8Array(27 + laces.length + payload.length)
  const view = new DataView(page.buffer)
  page.set([0x4f, 0x67, 0x67, 0x53, 0, flags])
  view.setBigInt64(6, granule, true)
  view.setUint32(14, 0x10203040, true)
  view.setUint32(18, sequence, true)
  page[26] = laces.length
  page.set(laces, 27)
  page.set(payload, 27 + laces.length)
  view.setUint32(22, oggPageCrc(page), true)
  return page
}

/** Synthetic bytes for showing a zero-length termination lace across two pages. */
export function makeExampleOgg() {
  const head = Uint8Array.of(79, 112, 117, 115, 72, 101, 97, 100, 1, 1, 56, 1, 0x44, 0xac, 0, 0, 0, 0, 0)
  const tags = Uint8Array.of(79, 112, 117, 115, 84, 97, 103, 115, 0, 0, 0, 0, 0, 0, 0, 0)
  const packet = makeOpusPacket(31, false, [254])
  const nextPacket = makeOpusPacket(31, false, [40])
  const pages = [
    makeExamplePage(0, 2, 0n, [head.length], head),
    makeExamplePage(1, 0, 0n, [tags.length], tags),
    makeExamplePage(2, 0, -1n, [255], packet),
    makeExamplePage(3, 5, 1_752n, [0, nextPacket.length], nextPacket),
  ]
  const bytes = new Uint8Array(pages.reduce((sum, page) => sum + page.length, 0))
  let offset = 0
  for (const page of pages) {
    bytes.set(page, offset)
    offset += page.length
  }
  return bytes
}
