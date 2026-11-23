import { AacBits, aacChannelCount, aacSampleRates } from './aacBitFields.ts'
import type { AacBitField, AacIssue } from './aacBitFields.ts'
import type { BoundedByteReader } from './boundedByteReader.ts'

export const maxAdtsFrameBytes = 8191
const baseAdtsHeaderBytes = 7
const maxAdtsHeaderBytes = 15

export interface AdtsBlockRange {
  start: number
  end: number
  crcStart: number
}

export interface AdtsHeader {
  mpegVersion: 2 | 4
  profile: number
  rateHz: number
  channelConfiguration: number
  channels?: number
  frameLength: number
  headerLength: number
  bufferFullness: number
  rawDataBlocks: number
  protectionAbsent: boolean
  headerCrc?: number
  protectedBlocks?: AdtsBlockRange[]
}

interface AdtsHeaderResult {
  fields: AacBitField[]
  issues: AacIssue[]
  header?: AdtsHeader
}

function readBaseHeader(bits: AacBits): AdtsHeader {
  const sync = bits.read('syncword', 12)
  const id = bits.read('ID', 1)
  const layer = bits.read('layer', 2)
  const protectionAbsent = bits.read('protection_absent', 1) === 1
  const profile = bits.read('profile_ObjectType', 2)
  const rateIndex = bits.read('sampling_frequency_index', 4)
  bits.read('private_bit', 1)
  const channelConfiguration = bits.read('channel_configuration', 3)
  bits.read('original_copy', 1)
  bits.read('home', 1)
  bits.read('copyright_identification_bit', 1)
  bits.read('copyright_identification_start', 1)
  const frameLength = bits.read('aac_frame_length', 13)
  const bufferFullness = bits.read('adts_buffer_fullness', 11)
  const rawDataBlocks = bits.read('number_of_raw_data_blocks_in_frame', 2) + 1

  if (sync !== 0xfff) throw new RangeError('Expected the 12-bit ADTS syncword 0xFFF')
  if (layer !== 0) throw new RangeError('ADTS layer bits must be zero')
  if (id === 1 && profile === 3) throw new RangeError('Profile bits 3 are reserved for MPEG-2 ADTS')
  const rateHz = aacSampleRates[rateIndex]
  if (rateHz === undefined || (id === 1 && rateIndex === 12)) {
    throw new RangeError(`Sampling frequency index ${rateIndex} is reserved or forbidden for MPEG-${id === 1 ? 2 : 4} ADTS`)
  }
  const headerLength = protectionAbsent ? 7 : 7 + 2 * rawDataBlocks
  const blockCrcBytes = !protectionAbsent && rawDataBlocks > 1 ? 2 * rawDataBlocks : 0
  if (frameLength < headerLength + rawDataBlocks + blockCrcBytes) {
    throw new RangeError('Declared frame length cannot contain its header and raw data blocks')
  }
  return { mpegVersion: id === 1 ? 2 : 4, profile, rateHz, channelConfiguration,
    channels: aacChannelCount(channelConfiguration), frameLength, headerLength, bufferFullness,
    rawDataBlocks, protectionAbsent }
}

function readAdtsErrorChecks(bits: AacBits, header: AdtsHeader) {
  if (header.protectionAbsent) return
  const positions = Array.from({ length: header.rawDataBlocks - 1 }, (_, index) => (
    bits.read(`raw_data_block_position(${index + 1})`, 16)
  ))
  header.headerCrc = bits.read(header.rawDataBlocks === 1 ? 'crc_check (frame)' : 'crc_check (header)', 16)
  if (positions.length === 0) return

  // The transmitted positions are cumulative byte distances from the first raw block.
  header.protectedBlocks = [...positions, header.frameLength - header.headerLength].map((position, index) => {
    const start = header.headerLength + (positions[index - 1] ?? 0)
    const end = header.headerLength + position
    if (end > header.frameLength || end - start < 3) {
      throw new RangeError('Protected raw data block positions must be ordered and leave room for each block and CRC')
    }
    return { start, end: end - 2, crcStart: end - 2 }
  })
}

export function parseAdtsHeader(bytes: Uint8Array, mode: 'header' | 'frame' = 'header'): AdtsHeaderResult {
  const bits = new AacBits(bytes)
  const issues: AacIssue[] = []
  try {
    const header = readBaseHeader(bits)
    readAdtsErrorChecks(bits, header)
    if (mode === 'frame' && bytes.length !== header.frameLength) {
      throw new RangeError(`Expected ${header.frameLength} bytes from aac_frame_length, received ${bytes.length}`)
    }
    if (mode === 'header' && bytes.length !== header.headerLength) {
      throw new RangeError(`Expected ${header.headerLength} header bytes, received ${bytes.length}. Use Complete frame mode to include the payload.`)
    }
    if (header.channelConfiguration === 0) {
      issues.push({ kind: 'unsupported', message: 'Channel configuration 0 requires a Program Config Element in the coded payload.' })
    }
    if (!header.protectionAbsent) {
      issues.push({ kind: 'note', message: 'CRC positions are identified. Checksum verification requires payload syntax and is outside this inspector.' })
    }
    if (header.rawDataBlocks > 1 && header.protectionAbsent) {
      issues.push({ kind: 'unsupported', message: 'Individual unprotected block boundaries require parsing the coded payload.' })
    }
    return { fields: bits.fields, issues, header }
  } catch (error) {
    return { fields: bits.fields, issues: [{ kind: 'invalid', message: (error as Error).message }] }
  }
}

export const adtsScanLimits = {
  maxReadBytes: maxAdtsHeaderBytes,
  maxTotalBytes: 1920,
  maxFrames: 128,
  maxScanBytes: 512 * 1024,
}

export interface AdtsScanRecord {
  offset: bigint
  end: bigint
  prefix: Uint8Array
  fields: AacBitField[]
  issues: AacIssue[]
  header: AdtsHeader
}

export interface AdtsScanResult {
  records: AdtsScanRecord[]
  offset: bigint
  status: 'complete' | 'limit' | 'invalid'
  detail: string
}

export async function scanAdts(reader: BoundedByteReader): Promise<AdtsScanResult> {
  const records: AdtsScanRecord[] = []
  let offset = 0n
  if (reader.byteLength === 0n) return { records, offset, status: 'invalid', detail: 'The file is empty.' }
  while (offset < reader.byteLength) {
    if (records.length === adtsScanLimits.maxFrames) {
      return { records, offset, status: 'limit', detail: 'Frame count limit reached.' }
    }
    const remaining = reader.byteLength - offset
    if (remaining < BigInt(baseAdtsHeaderBytes)) {
      return { records, offset, status: 'invalid', detail: 'Truncated ADTS header or trailing bytes.' }
    }
    if (offset + BigInt(baseAdtsHeaderBytes) > BigInt(adtsScanLimits.maxScanBytes)) {
      return { records, offset, status: 'limit', detail: 'Scan depth limit reached.' }
    }
    const base = await reader.read(offset, baseAdtsHeaderBytes)
    let header: AdtsHeader
    try {
      header = readBaseHeader(new AacBits(base))
    } catch (error) {
      return { records, offset, status: 'invalid', detail: (error as Error).message }
    }
    const end = offset + BigInt(header.frameLength)
    if (end > reader.byteLength) {
      return { records, offset, status: 'invalid', detail: `Declared ${header.frameLength}-byte frame extends past the file.` }
    }
    if (end > BigInt(adtsScanLimits.maxScanBytes)) {
      return { records, offset, status: 'limit', detail: 'Next frame crosses the scan depth limit.' }
    }
    const prefix = new Uint8Array(header.headerLength)
    prefix.set(base)
    if (header.headerLength > baseAdtsHeaderBytes) {
      prefix.set(await reader.read(offset + BigInt(baseAdtsHeaderBytes), header.headerLength - baseAdtsHeaderBytes), baseAdtsHeaderBytes)
    }
    const parsed = parseAdtsHeader(prefix)
    if (!parsed.header) return { records, offset, status: 'invalid', detail: parsed.issues[0].message }
    records.push({ offset, end, prefix, fields: parsed.fields, issues: parsed.issues, header: parsed.header })
    offset = end
  }
  return { records, offset, status: 'complete', detail: 'Declared frame boundaries reach the end of the file.' }
}
