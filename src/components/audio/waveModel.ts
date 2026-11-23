import { rational } from '../../data/exactRational.ts'
import type { Rational } from '../../data/exactRational.ts'
import type { BoundedByteReader } from './boundedByteReader.ts'
import { waveRolesFromMask, waveSpeakerOrder } from './channelModel.ts'
import type { SpeakerRole } from './channelModel.ts'

export const waveScanLimits = {
  maxReadBytes: 40,
  maxTotalBytes: 2048,
  maxChunks: 128,
  maxSizeEntries: 32,
  maxMetadataOffset: 16n * 1024n ** 3n,
} as const

const sentinel = 0xffffffff
const le = true
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const fourCC = (bytes: Uint8Array) => String.fromCharCode(...bytes.subarray(0, 4))

export interface WaveChunk {
  id: string
  start: bigint
  payloadStart: bigint
  size: bigint
  payloadEnd: bigint
  next: bigint
  sizeSource: '32-bit' | 'ds64 dataSize' | 'ds64 table'
}

export interface WaveFormat {
  tag: number
  encoding: 'integer PCM' | 'IEEE float' | 'unsupported'
  channels: number
  sampleRate: number
  averageBytesPerSecond: number
  blockAlign: number
  bitsPerSample: number
  extensionBytes: number | null
  validBits: number | null
  channelMask: number | null
  roles: SpeakerRole[]
  subFormat: string | null
}

interface DataSize64 {
  riffSize: bigint
  dataSize: bigint
  sampleCount: bigint
  entries: { id: string; size: bigint; used: boolean }[]
  tableLength: number
}

export interface WaveScanResult {
  status: 'complete' | 'invalid' | 'truncated' | 'unsupported' | 'limit'
  message: string
  bytesRequested: number
  kind: 'RIFF' | 'RF64' | null
  end: bigint | null
  chunks: WaveChunk[]
  format: WaveFormat | null
  data: WaveChunk | null
  fact: { stored: number; samples: bigint } | null
  ds64: DataSize64 | null
  frameCount: bigint | null
  duration: Rational | null
  warnings: string[]
}

function hex(value: number, digits: number) {
  return value.toString(16).padStart(digits, '0')
}

function readFormat(bytes: Uint8Array): WaveFormat {
  const view = viewOf(bytes)
  const tag = view.getUint16(0, le)
  const format: WaveFormat = {
    tag,
    encoding: 'unsupported',
    channels: view.getUint16(2, le),
    sampleRate: view.getUint32(4, le),
    averageBytesPerSecond: view.getUint32(8, le),
    blockAlign: view.getUint16(12, le),
    bitsPerSample: view.getUint16(14, le),
    extensionBytes: bytes.length >= 18 ? view.getUint16(16, le) : null,
    validBits: null,
    channelMask: null,
    roles: [],
    subFormat: null,
  }
  let encodingTag = tag
  if (tag === 0xfffe && bytes.length >= 40 && format.extensionBytes !== null && format.extensionBytes >= 22) {
    format.validBits = view.getUint16(18, le)
    format.channelMask = view.getUint32(20, le)
    const data1 = view.getUint32(24, le)
    const data2 = view.getUint16(28, le)
    const data3 = view.getUint16(30, le)
    const guidEnd = Array.from(bytes.subarray(32, 40), (byte) => hex(byte, 2)).join('')
    format.subFormat = [hex(data1, 8), hex(data2, 4), hex(data3, 4), guidEnd.slice(0, 4), guidEnd.slice(4)].join('-')
    encodingTag = data2 === 0 && data3 === 0x0010 && guidEnd === '800000aa00389b71' ? data1 : 0
  }
  if (encodingTag === 1) format.encoding = 'integer PCM'
  if (encodingTag === 3) format.encoding = 'IEEE float'
  return format
}

function formatError(format: WaveFormat, size: bigint) {
  if (size === 17n || (format.extensionBytes !== null && BigInt(18 + format.extensionBytes) > size)) {
    return 'fmt extension length exceeds its chunk'
  }
  if (format.tag === 0xfffe && format.subFormat === null) return 'Extensible fmt requires a 22-byte extension'
  if (!format.channels || !format.sampleRate || !format.blockAlign) return 'fmt channels, sample rate and block alignment must be nonzero'
  if (format.encoding === 'unsupported') return null
  const { bitsPerSample, channels, encoding, blockAlign, sampleRate, validBits } = format
  if (encoding === 'IEEE float' ? ![32, 64].includes(bitsPerSample) : bitsPerSample < 1 || bitsPerSample > 32) {
    return 'Unsupported sample container width'
  }
  if (validBits !== null && (bitsPerSample % 8 !== 0 || validBits < 1 || validBits > bitsPerSample ||
    (encoding === 'IEEE float' && validBits !== bitsPerSample))) {
    return 'Extensible valid bits disagree with the byte-aligned sample container'
  }
  if (blockAlign !== channels * Math.ceil(bitsPerSample / 8)) return 'fmt block alignment disagrees with the sample width and channel count'
  if (format.averageBytesPerSecond !== sampleRate * blockAlign) return 'fmt average byte rate disagrees with sample rate × block alignment'
  return null
}

function locatedChunk(id: string, start: bigint, size: bigint, sizeSource: WaveChunk['sizeSource']): WaveChunk {
  const payloadStart = start + 8n
  const payloadEnd = payloadStart + size
  return { id, start, payloadStart, size, payloadEnd, next: payloadEnd + (size % 2n), sizeSource }
}

/** Top-level RIFF/RF64 WAVE structure. Payloads are skipped by exact size. I/O and cancellation errors reject. */
export async function scanWave(reader: BoundedByteReader): Promise<WaveScanResult> {
  const result: WaveScanResult = {
    status: 'complete', message: '', bytesRequested: 0, kind: null, end: null, chunks: [],
    format: null, data: null, fact: null, ds64: null, frameCount: null, duration: null, warnings: [],
  }
  function stop(status: WaveScanResult['status'], message: string) {
    return { ...result, status, message, bytesRequested: reader.bytesRequested }
  }
  if (reader.byteLength < 12n) return stop('truncated', 'Incomplete WAVE form header')
  const header = await reader.read(0n, 12)
  const kind = fourCC(header)
  if (kind === 'RIFX' || kind === 'BW64') return stop('unsupported', kind + ' is outside this WAVE scan')
  if (kind !== 'RIFF' && kind !== 'RF64' || fourCC(header.subarray(8)) !== 'WAVE') {
    return stop('invalid', 'Expected a RIFF or RF64 WAVE form')
  }
  result.kind = kind
  const storedRiffSize = viewOf(header).getUint32(4, le)
  let offset = 12n
  let formSize = BigInt(storedRiffSize)

  if (kind === 'RF64') {
    if (storedRiffSize !== sentinel) return stop('invalid', 'RF64 form size must use the 0xffffffff sentinel')
    if (reader.byteLength < 20n) return stop('truncated', 'Incomplete RF64 ds64 header')
    const dsHeader = await reader.read(offset, 8)
    if (fourCC(dsHeader) !== 'ds64') return stop('invalid', 'RF64 requires ds64 as its first chunk')
    const chunk = locatedChunk('ds64', offset, BigInt(viewOf(dsHeader).getUint32(4, le)), '32-bit')
    if (chunk.next > reader.byteLength) return stop('truncated', 'ds64 crosses the physical file end')
    if (chunk.size < 28n) return stop('invalid', 'ds64 is too short for the fixed fields')
    const view = viewOf(await reader.read(chunk.payloadStart, 28))
    const tableLength = view.getUint32(24, le)
    const ds64: DataSize64 = {
      riffSize: view.getBigUint64(0, le), dataSize: view.getBigUint64(8, le),
      sampleCount: view.getBigUint64(16, le), entries: [], tableLength,
    }
    result.ds64 = ds64
    formSize = ds64.riffSize
    result.end = 8n + formSize
    if (chunk.next > result.end) return stop('invalid', 'ds64 crosses the declared RF64 form end')
    if (28n + 12n * BigInt(tableLength) > chunk.size) return stop('invalid', 'ds64 table exceeds its chunk')
    result.chunks.push(chunk)
    if (tableLength > waveScanLimits.maxSizeEntries) return stop('limit', 'ds64 size-table entry limit reached')
    for (let index = 0; index < tableLength; index++) {
      const entry = await reader.read(chunk.payloadStart + 28n + 12n * BigInt(index), 12)
      ds64.entries.push({ id: fourCC(entry), size: viewOf(entry).getBigUint64(4, le), used: false })
    }
    offset = chunk.next
  }

  const end = 8n + formSize
  result.end = end
  if (end < offset) return stop('invalid', 'Form ends inside its own header')
  if (end < reader.byteLength) result.warnings.push(`${reader.byteLength - end} trailing bytes outside the WAVE form`)

  while (offset < end) {
    if (result.chunks.length === waveScanLimits.maxChunks || offset + 8n > waveScanLimits.maxMetadataOffset) {
      return stop('limit', 'WAVE chunk count or metadata offset limit reached')
    }
    if (offset + 8n > end) return stop('invalid', 'Incomplete chunk header inside the declared form')
    if (offset + 8n > reader.byteLength) return stop('truncated', 'Incomplete chunk header at the physical file end')
    const chunkHeader = await reader.read(offset, 8)
    const id = fourCC(chunkHeader)
    const size32 = viewOf(chunkHeader).getUint32(4, le)
    let size = BigInt(size32)
    let source: WaveChunk['sizeSource'] = '32-bit'
    const ds64 = result.ds64
    if (ds64 && size32 === sentinel) {
      if (id === 'data') {
        size = ds64.dataSize
        source = 'ds64 dataSize'
      } else {
        const entry = ds64.entries.find((item) => item.id === id && !item.used)
        if (!entry) return stop('invalid', `Missing ds64 size for ${id}`)
        entry.used = true
        size = entry.size
        source = 'ds64 table'
      }
    }
    const chunk = locatedChunk(id, offset, size, source)
    if (chunk.next > end) return stop('invalid', `${id} chunk or its pad crosses the declared form end`)
    if (chunk.next > reader.byteLength) return stop('truncated', `${id} chunk or its pad crosses the physical file end`)
    result.chunks.push(chunk)
    const payload = chunk.payloadStart
    if (id === 'fmt ') {
      if (result.format) return stop('unsupported', 'Multiple fmt chunks are outside this scan')
      if (size < 16n) return stop('invalid', 'fmt is too short for the common fields')
      const length = Number(size < 40n ? size : 40n)
      if (payload + BigInt(length) > waveScanLimits.maxMetadataOffset) return stop('limit', 'WAVE metadata offset limit reached inside fmt')
      const format = readFormat(await reader.read(payload, length))
      result.format = format
      const error = formatError(format, size)
      if (error) return stop(error === 'Unsupported sample container width' ? 'unsupported' : 'invalid', error)
      if (format.channelMask) {
        if (format.channelMask >= 2 ** waveSpeakerOrder.length) result.warnings.push('Channel mask uses positions outside the named speaker bits')
        else {
          format.roles = waveRolesFromMask(format.channelMask)
          if (format.roles.length !== format.channels) result.warnings.push('Channel mask speaker count differs from fmt channel count')
        }
      }
    } else if (id === 'data') {
      if (!result.format) return stop('invalid', 'The fmt chunk must precede data')
      if (result.data) return stop('unsupported', 'Multiple data chunks are outside this scan')
      result.data = chunk
    } else if (id === 'fact') {
      if (result.fact) return stop('unsupported', 'Multiple fact chunks are outside this scan')
      if (size < 4n) return stop('invalid', 'fact is too short for the sample count')
      if (payload + 4n > waveScanLimits.maxMetadataOffset) return stop('limit', 'WAVE metadata offset limit reached inside fact')
      const stored = viewOf(await reader.read(payload, 4)).getUint32(0, le)
      result.fact = { stored, samples: ds64 && stored === sentinel ? ds64.sampleCount : BigInt(stored) }
    } else if (id === 'LIST' && size >= 4n) {
      if (payload + 4n > waveScanLimits.maxMetadataOffset) return stop('limit', 'WAVE metadata offset limit reached inside LIST')
      if (fourCC(await reader.read(payload, 4)) === 'wavl') return stop('unsupported', 'Nested LIST/wavl waveform data is outside this scan')
    } else if (id === 'ds64' && ds64) {
      return stop('invalid', 'RF64 has more than one ds64 chunk')
    }
    offset = chunk.next
  }

  const { format, data, fact, ds64 } = result
  if (!format || !data) return stop('invalid', 'Expected one fmt chunk and one top-level data chunk')
  if (ds64?.entries.some((entry) => !entry.used)) result.warnings.push('Unused ds64 size-table entries')
  if (format.encoding === 'unsupported') return stop('unsupported', 'WAVE encoding is outside the supported PCM and IEEE float variants')
  const stride = BigInt(format.blockAlign)
  if (data.size % stride !== 0n) return stop('invalid', 'data contains a partial sample frame')
  const frames = data.size / stride
  result.frameCount = frames
  result.duration = rational(frames, BigInt(format.sampleRate))
  if (fact && fact.samples !== frames) result.warnings.push('fact sample count differs from the derived frame count')
  if (!fact && format.encoding === 'IEEE float') result.warnings.push('IEEE float WAVE is missing fact')
  if (ds64 && ds64.sampleCount !== 0n && ds64.sampleCount !== frames) result.warnings.push('ds64 sample count differs from the derived frame count')
  return stop('complete', 'Reached the declared WAVE form end')
}
