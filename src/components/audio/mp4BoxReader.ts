import type { BoundedByteReader } from './boundedByteReader.ts'

export interface Mp4Box {
  readonly type: string
  readonly start: bigint
  readonly payloadStart: bigint
  readonly end: bigint
  readonly sizeEncoding: '32-bit' | '64-bit' | 'to EOF'
  readonly userType?: string
}

export class Mp4ReadError extends Error {
  readonly status: 'invalid' | 'truncated' | 'unsupported' | 'limit'

  constructor(status: Mp4ReadError['status'], message: string) {
    super(message)
    this.status = status
  }
}

export function mp4FourCC(view: DataView, offset: number) {
  return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3))
}

export function mp4Hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ')
}

async function readView(reader: BoundedByteReader, start: bigint, length: number) {
  const bytes = await reader.read(start, length)
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/**
 * Read a single ISO BMFF box header. The exclusive parent end must be within
 * the source. Size zero extends to the source end and must still fit the parent.
 * A successful read advances by at least the complete header size. Payload is
 * skipped. Callers control traversal, depth and record counts.
 */
export async function readMp4BoxHeader(reader: BoundedByteReader, start: bigint, parentEnd: bigint): Promise<Mp4Box> {
  if (start < 0n || start > parentEnd || parentEnd > reader.byteLength) throw new Mp4ReadError('invalid', 'Invalid box header bounds')
  if (parentEnd - start < 8n) throw new Mp4ReadError('truncated', `Incomplete box header at byte ${start}`)
  const header = await readView(reader, start, 8)
  const size32 = header.getUint32(0)
  const type = mp4FourCC(header, 4)
  const headerEnd = start + (size32 === 1 ? 16n : 8n)
  const payloadStart = headerEnd + (type === 'uuid' ? 16n : 0n)
  if (payloadStart > parentEnd) throw new Mp4ReadError('truncated', `Incomplete ${type} header at byte ${start}`)
  const size = size32 === 0 ? reader.byteLength - start : size32 === 1
    ? (await readView(reader, start + 8n, 8)).getBigUint64(0)
    : BigInt(size32)
  const end = start + size
  if (end < payloadStart) throw new Mp4ReadError('invalid', `${type} size is smaller than its header at byte ${start}`)
  if (end > reader.byteLength) throw new Mp4ReadError('truncated', `${type} extends beyond the file at byte ${start}`)
  if (end > parentEnd) throw new Mp4ReadError('invalid', `${type} exceeds its parent at byte ${start}`)
  const sizeEncoding = size32 === 0 ? 'to EOF' : size32 === 1 ? '64-bit' : '32-bit'
  const userType = type === 'uuid' ? mp4Hex(await reader.read(headerEnd, 16)).replaceAll(' ', '') : undefined
  return { type, start, payloadStart, end, sizeEncoding, userType }
}

/** Read exactly the requested bytes at a box-relative payload offset. */
export async function readMp4Payload(reader: BoundedByteReader, box: Mp4Box, length: number, relativeOffset = 0) {
  if (!Number.isSafeInteger(length) || length < 1 || !Number.isSafeInteger(relativeOffset) || relativeOffset < 0) {
    throw new Mp4ReadError('invalid', 'Invalid box payload read bounds')
  }
  const start = box.payloadStart + BigInt(relativeOffset)
  if (start + BigInt(length) > box.end) throw new Mp4ReadError('invalid', `${box.type} payload is too short at byte ${box.start}`)
  return readView(reader, start, length)
}

/** Read a FullBox prefix and reject versions whose field layouts the caller does not support. */
export async function readMp4FullBox(reader: BoundedByteReader, box: Mp4Box, versions: readonly number[]) {
  const head = await readMp4Payload(reader, box, 4)
  const word = head.getUint32(0)
  const version = word >>> 24
  if (!versions.includes(version)) throw new Mp4ReadError('unsupported', `${box.type} version ${version} is unsupported`)
  return { version, flags: word & 0xffffff }
}
