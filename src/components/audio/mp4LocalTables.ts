import type { BoundedByteReader } from './boundedByteReader.ts'
import { Mp4ReadError, readMp4FullBox, readMp4Payload } from './mp4BoxReader.ts'
import type { Mp4Box } from './mp4BoxReader.ts'
import type { Mp4SampleTables } from './mp4SampleTable.ts'

export const mp4MaxTableEntries = 65536

export function uniqueMp4Box<Box extends Mp4Box>(boxes: readonly Box[], types: string, required: true): Box
export function uniqueMp4Box<Box extends Mp4Box>(boxes: readonly Box[], types: string, required?: false): Box | undefined
export function uniqueMp4Box<Box extends Mp4Box>(boxes: readonly Box[], types: string, required = false) {
  const matching = boxes.filter(({ type }) => types.split('/').includes(type))
  if (matching.length > 1) throw new Mp4ReadError('invalid', `Duplicate or conflicting ${types} boxes`)
  if (required && matching.length === 0) throw new Mp4ReadError('invalid', `Missing ${types} box`)
  return matching[0]
}

function checkLength(box: Mp4Box, headerBytes: number, count: number, rowBytes: number, limit = mp4MaxTableEntries) {
  if (box.end - box.payloadStart !== BigInt(headerBytes + Math.ceil(count * rowBytes))) {
    throw new Mp4ReadError('invalid', `${box.type} entry count and payload length disagree`)
  }
  if (count > limit) throw new Mp4ReadError('limit', `${box.type} exceeds the ${limit.toLocaleString('en-US')}-entry limit`)
}

async function tableRows<Row>(reader: BoundedByteReader, box: Mp4Box, rowBytes: number,
  row: (view: DataView, offset: number) => Row, limit = mp4MaxTableEntries) {
  const count = (await readMp4Payload(reader, box, 4, 4)).getUint32(0)
  checkLength(box, 8, count, rowBytes, limit)
  if (count === 0) return []
  const view = await readMp4Payload(reader, box, count * rowBytes, 8)
  return Array.from({ length: count }, (_, index) => row(view, index * rowBytes))
}

async function readSampleSizes(reader: BoundedByteReader, box: Mp4Box): Promise<Mp4SampleTables['sizes']> {
  await readMp4FullBox(reader, box, [0])
  const view = await readMp4Payload(reader, box, 8, 4)
  const count = view.getUint32(4)
  if (box.type === 'stsz') {
    const commonSize = view.getUint32(0)
    if (commonSize > 0) {
      checkLength(box, 12, 0, 0)
      return { kind: 'stsz', count, commonSize }
    }
    checkLength(box, 12, count, 4)
    const sizes = new Uint32Array(count)
    if (count) {
      const data = await readMp4Payload(reader, box, count * 4, 12)
      sizes.forEach((_, index) => { sizes[index] = data.getUint32(index * 4) })
    }
    return { kind: 'stsz', sizes }
  }
  const fieldSize = view.getUint8(3)
  if (fieldSize !== 4 && fieldSize !== 8 && fieldSize !== 16) throw new Mp4ReadError('unsupported', `stz2 field width ${fieldSize} is unsupported`)
  checkLength(box, 12, count, fieldSize / 8)
  const sizes = new Uint16Array(count)
  if (count) {
    const data = await readMp4Payload(reader, box, Math.ceil(count * fieldSize / 8), 12)
    sizes.forEach((_, index) => {
      if (fieldSize === 4) sizes[index] = (data.getUint8(index >> 1) >> (index % 2 === 0 ? 4 : 0)) & 0xf
      else sizes[index] = fieldSize === 8 ? data.getUint8(index) : data.getUint16(index * 2)
    })
  }
  return { kind: 'stz2', fieldSize, sizes }
}

export async function readMp4FlatTables(reader: BoundedByteReader, boxes: readonly Mp4Box[]) {
  const sizeBox = uniqueMp4Box(boxes, 'stsz/stz2', true)
  const offsetBox = uniqueMp4Box(boxes, 'stco/co64', true)
  const stscBox = uniqueMp4Box(boxes, 'stsc', true)
  const sttsBox = uniqueMp4Box(boxes, 'stts', true)
  const cttsBox = uniqueMp4Box(boxes, 'ctts')
  const stssBox = uniqueMp4Box(boxes, 'stss')
  for (const box of [offsetBox, stscBox, sttsBox, stssBox]) {
    if (box) await readMp4FullBox(reader, box, [0])
  }
  const sizes = await readSampleSizes(reader, sizeBox)
  const kind: Mp4SampleTables['chunkOffsets']['kind'] = offsetBox.type === 'co64' ? 'co64' : 'stco'
  const entries = await tableRows(reader, offsetBox, kind === 'co64' ? 8 : 4,
    (view, offset) => kind === 'co64' ? view.getBigUint64(offset) : BigInt(view.getUint32(offset)))
  const stsc = await tableRows(reader, stscBox, 12, (view, offset) => ({
    firstChunk: view.getUint32(offset), samplesPerChunk: view.getUint32(offset + 4), descriptionIndex: view.getUint32(offset + 8),
  }))
  const stts = await tableRows(reader, sttsBox, 8, (view, offset) => ({ count: view.getUint32(offset), delta: view.getUint32(offset + 4) }))
  let ctts: Mp4SampleTables['ctts']
  if (cttsBox) {
    const { version } = await readMp4FullBox(reader, cttsBox, [0, 1])
    const runs = await tableRows(reader, cttsBox, 8, (view, offset) => ({
      count: view.getUint32(offset), offset: version === 0 ? view.getUint32(offset + 4) : view.getInt32(offset + 4),
    }))
    ctts = { version: version === 0 ? 0 : 1, runs }
  }
  const syncSamples = stssBox && await tableRows(reader, stssBox, 4, (view, offset) => view.getUint32(offset))
  const chunkOffsets: Mp4SampleTables['chunkOffsets'] = { kind, entries }
  return { sizes, chunkOffsets, stsc, stts, ctts, syncSamples }
}

export async function readMp4Edits(reader: BoundedByteReader, box: Mp4Box): Promise<Mp4SampleTables['edits']> {
  const { version } = await readMp4FullBox(reader, box, [0, 1])
  const wide = version === 1
  const entries = await tableRows(reader, box, wide ? 20 : 12, (view, offset) => ({
    segmentDuration: wide ? view.getBigUint64(offset) : BigInt(view.getUint32(offset)),
    mediaTime: wide ? view.getBigInt64(offset + 8) : BigInt(view.getInt32(offset + 4)),
    mediaRate: view.getInt32(offset + (wide ? 16 : 8)) / 65536,
  }), 64)
  if (entries.some(({ mediaRate }) => mediaRate !== 1)) throw new Mp4ReadError('unsupported', 'Only rate-one elst entries are supported')
  return { version: wide ? 1 : 0, entries }
}
