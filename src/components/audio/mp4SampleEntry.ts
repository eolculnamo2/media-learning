import { aacObjectTypeName, maxAscBytes, parseAudioSpecificConfig } from './audioSpecificConfig.ts'
import type { BoundedByteReader } from './boundedByteReader.ts'
import { Mp4ReadError, mp4Hex, readMp4FullBox, readMp4Payload } from './mp4BoxReader.ts'
import type { Mp4Box } from './mp4BoxReader.ts'
import type { Mp4SampleDescription } from './mp4SampleTable.ts'

export interface Mp4LocalDescription extends Mp4SampleDescription {
  readonly version: number | null
  readonly entryChannels?: number
  readonly entrySampleSize?: number
  readonly entryRateHz?: number
  readonly encrypted: boolean
  readonly config?: { readonly type: string; readonly hex?: string; readonly fields: readonly string[] }
  readonly notices: readonly string[]
}

const configTypes: Readonly<Record<string, string>> = {
  mp4a: 'esds', Opus: 'dOps', 'ac-3': 'dac3', 'ec-3': 'dec3', fLaC: 'dfLa', alac: 'alac',
}
const fixedIsoEntries = new Set([...Object.keys(configTypes), 'enca', 'samr', 'sawb', 'mp4s'])
const maxDescriptorBytes = 4096

interface Descriptor { tag: number; start: number; end: number }

function findDescriptor(view: DataView, start: number, end: number, tag: number): Descriptor | undefined {
  let offset = start
  while (offset < end) {
    const currentTag = view.getUint8(offset++)
    let length = 0
    for (let group = 0; ; group++) {
      if (offset >= end || group === 4) throw new Mp4ReadError('invalid', 'Invalid esds descriptor length')
      const byte = view.getUint8(offset++)
      length = length * 128 + (byte & 127)
      if ((byte & 128) === 0) break
    }
    const next = offset + length
    if (next > end) throw new Mp4ReadError('invalid', 'esds descriptor extends beyond its parent')
    if (currentTag === tag) return { tag, start: offset, end: next }
    offset = next
  }
  return undefined
}

function viewBytes(view: DataView, start: number, length: number) {
  return new Uint8Array(view.buffer, view.byteOffset + start, length)
}

async function readEsds(reader: BoundedByteReader, box: Mp4Box): Promise<Mp4LocalDescription['config']> {
  await readMp4FullBox(reader, box, [0])
  const length = box.end - box.payloadStart - 4n
  if (length > BigInt(maxDescriptorBytes)) throw new Mp4ReadError('limit', 'esds descriptor data exceeds 4 KiB')
  if (length < 1n) throw new Mp4ReadError('invalid', 'Missing esds descriptor data')
  const view = await readMp4Payload(reader, box, Number(length), 4)
  const es = findDescriptor(view, 0, view.byteLength, 3)
  if (!es || es.end - es.start < 3) throw new Mp4ReadError('invalid', 'Missing or incomplete ES_Descriptor')
  const flags = view.getUint8(es.start + 2)
  let offset = es.start + 3 + ((flags & 0x80) ? 2 : 0)
  if (flags & 0x40) {
    if (offset >= es.end) throw new Mp4ReadError('invalid', 'Incomplete ES_Descriptor URL length')
    offset += 1 + view.getUint8(offset)
  }
  if (flags & 0x20) offset += 2
  const config = findDescriptor(view, offset, es.end, 4)
  if (!config || config.end - config.start < 13) throw new Mp4ReadError('invalid', 'Missing or incomplete DecoderConfigDescriptor')
  const objectType = view.getUint8(config.start)
  const fields = [`Object type indication 0x${objectType.toString(16).padStart(2, '0')}`]
  const specific = findDescriptor(view, config.start + 13, config.end, 5)
  if (!specific) return { type: box.type, fields: [...fields, 'DecoderSpecificInfo absent'] }
  const size = specific.end - specific.start
  const limited = viewBytes(view, specific.start, Math.min(size, maxAscBytes))
  if (![0x40, 0x66, 0x67, 0x68].includes(objectType)) {
    fields.push('Unsupported DecoderSpecificInfo interpretation for this object type')
  } else if (size > maxAscBytes) {
    fields.push(`Unsupported ASC length ${size} B · showing the first ${maxAscBytes} B`)
  } else {
    const asc = parseAudioSpecificConfig(limited)
    if (asc.coreObjectType !== undefined) fields.push(`${aacObjectTypeName(asc.coreObjectType)} · core object type ${asc.coreObjectType}`)
    if (asc.coreRateHz !== undefined) fields.push(`AAC core rate ${asc.coreRateHz} Hz`)
    if (asc.extensionRateHz !== undefined) fields.push(`AAC extension rate ${asc.extensionRateHz} Hz`)
    if (asc.channelConfiguration !== undefined) fields.push(`AAC channel configuration ${asc.channelConfiguration}`)
    if (asc.coreSamplesPerAccessUnit !== undefined) fields.push(`${asc.coreSamplesPerAccessUnit} core PCM frames per AU`)
    fields.push(...asc.issues.map(({ kind, message }) => `${kind}: ${message}`))
  }
  return { type: box.type, hex: mp4Hex(limited), fields }
}

async function readDOps(reader: BoundedByteReader, box: Mp4Box): Promise<Mp4LocalDescription['config']> {
  const view = await readMp4Payload(reader, box, 11)
  const version = view.getUint8(0)
  if (version !== 0) throw new Mp4ReadError('unsupported', `dOps version ${version} is unsupported`)
  const channels = view.getUint8(1)
  const family = view.getUint8(10)
  if (channels < 1 || (family === 0 && channels > 2)) throw new Mp4ReadError('invalid', 'Invalid dOps channel count')
  const length = family === 0 ? 11 : 13 + channels
  if (box.end - box.payloadStart !== BigInt(length)) throw new Mp4ReadError('invalid', 'dOps field layout and payload length disagree')
  const fields = [
    `${channels} Opus output channels`, `Pre-skip ${view.getUint16(2)} samples at 48,000 Hz`,
    `Input sample rate field ${view.getUint32(4)} Hz`, `Output gain ${view.getInt16(8) / 256} dB`, `Channel mapping family ${family}`,
  ]
  if (family !== 0) {
    const map = await readMp4Payload(reader, box, 2 + channels, 11)
    const streams = map.getUint8(0)
    const coupled = map.getUint8(1)
    const routing = viewBytes(map, 2, channels)
    if (!streams || coupled > streams || streams + coupled > 255 || routing.some((channel) => channel !== 255 && channel >= streams + coupled)) {
      throw new Mp4ReadError('invalid', 'Invalid dOps channel mapping')
    }
    fields.push(`${streams} streams · ${coupled} coupled`, `Channel mapping ${routing.join(', ')}`)
    if (family !== 1 && family !== 255) fields.push('Unsupported speaker interpretation for this mapping family')
  }
  return { type: box.type, fields }
}

export async function readMp4Description<Box extends Mp4Box>(reader: BoundedByteReader, box: Box, readChildren: (start: bigint) => Promise<readonly Box[]>): Promise<Mp4LocalDescription> {
  const generic = await readMp4Payload(reader, box, 8)
  const format = box.type
  const dataReferenceIndex = generic.getUint16(6)
  const base = { format, dataReferenceIndex, encrypted: format === 'enca' }
  if (!fixedIsoEntries.has(format)) return { ...base, version: null, notices: ['Unsupported sample-entry layout · generic data reference only'] }
  const version = (await readMp4Payload(reader, box, 2, 8)).getUint16(0)
  if (version !== 0) return { ...base, version, notices: [`Unsupported QuickTime sound sample entry version ${version}`] }
  const view = await readMp4Payload(reader, box, 18, 10)
  const children = await readChildren(box.payloadStart + 28n)
  const encrypted = base.encrypted || children.some(({ type }) => type === 'sinf')
  const notices: string[] = []
  if (encrypted) notices.push('Unsupported protected sample entry · payload preview disabled')
  if (children.some(({ type }) => type === 'wave')) notices.push('Unsupported QuickTime wave extension · child configuration remains opaque')
  if (children.some(({ type }) => type === 'chan' || type === 'chnl')) notices.push('Channel layout extension present · speaker assignments are unsupported')
  const configType = configTypes[format]
  const configBoxes = configType ? children.filter(({ type }) => type === configType) : []
  let config: Mp4LocalDescription['config']
  if (configBoxes.length > 1) notices.push(`Invalid duplicate ${configType} configuration boxes`)
  else if (configBoxes.length === 1) {
    const [configBox] = configBoxes
    try {
      if (configType === 'esds') config = await readEsds(reader, configBox)
      else if (configType === 'dOps') config = await readDOps(reader, configBox)
      else {
        const length = Number(configBox.end - configBox.payloadStart < 24n ? configBox.end - configBox.payloadStart : 24n)
        const raw = length ? await readMp4Payload(reader, configBox, length) : null
        config = { type: configType, hex: raw ? mp4Hex(viewBytes(raw, 0, length)) : undefined, fields: ['Unsupported codec configuration fields · showing up to 24 payload bytes'] }
      }
    } catch (error) {
      if (!(error instanceof Mp4ReadError)) throw error
      notices.push(`${error.status}: ${error.message}`)
    }
  } else if (configType) notices.push(`Missing top-level ${configType} configuration in this entry`)
  return {
    ...base, encrypted, version, config, notices,
    entryChannels: view.getUint16(6), entrySampleSize: view.getUint16(8), entryRateHz: view.getUint32(14) / 65536,
  }
}
