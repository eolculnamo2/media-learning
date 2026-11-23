export interface ByteReadLimits {
  maxReadBytes: number
  maxTotalBytes: number
}

/** Byte offsets and size are exact. Lengths are bounded Numbers. Each read is exact or rejects. */
export interface BoundedByteReader {
  readonly byteLength: bigint
  readonly bytesRequested: number
  read(offset: bigint, length: number): Promise<Uint8Array>
}

/** Budgets include attempted I/O and are reserved before awaiting, including concurrent reads. */
export function createBoundedByteReader(
  byteLength: bigint,
  readSlice: (start: bigint, end: bigint) => Promise<Uint8Array>,
  { maxReadBytes, maxTotalBytes }: ByteReadLimits,
  signal?: AbortSignal,
): BoundedByteReader {
  if (byteLength < 0n || !Number.isSafeInteger(maxReadBytes) || maxReadBytes < 1
    || !Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < maxReadBytes) {
    throw new RangeError('Invalid byte source size or read limits')
  }
  let bytesRequested = 0
  return {
    byteLength,
    get bytesRequested() { return bytesRequested },
    async read(offset, length) {
      signal?.throwIfAborted()
      if (!Number.isSafeInteger(length) || length < 1 || length > maxReadBytes) {
        throw new RangeError('Read length exceeds the per-read byte limit')
      }
      const end = offset + BigInt(length)
      if (offset < 0n || end > byteLength) throw new RangeError('Read lies outside the byte source')
      if (length > maxTotalBytes - bytesRequested) throw new RangeError('Total read budget exhausted')
      bytesRequested += length
      const bytes = await readSlice(offset, end)
      signal?.throwIfAborted()
      if (bytes.length !== length) throw new RangeError('Byte source returned a short or oversized read')
      return bytes
    },
  }
}

export function createBlobByteReader(blob: Blob, limits: ByteReadLimits, signal?: AbortSignal) {
  if (!Number.isSafeInteger(blob.size)) throw new RangeError('File size exceeds the exact Blob offset range')
  return createBoundedByteReader(BigInt(blob.size), async (offset, end) => (
    new Uint8Array(await blob.slice(Number(offset), Number(end)).arrayBuffer())
  ), limits, signal)
}
