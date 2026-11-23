export type OverflowPolicy = 'drop-newest' | 'backpressure'
export type UnderrunPolicy = 'play-partial' | 'wait-for-full'

export interface PlaybackRing {
  readonly capacity: number
  readonly readCursor: number
  readonly writeCursor: number
}

function requireInteger(value: number, min: number, max: number, label: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`)
  }
}

function ringSpans(cursor: number, frames: number, capacity: number) {
  const start = cursor % capacity
  const first = Math.min(frames, capacity - start)
  const spans: { start: number; end: number }[] = []
  if (first) spans.push({ start, end: start + first })
  if (frames > first) spans.push({ start: 0, end: frames - first })
  return spans
}

/** Counts describe sample frames, including one value for every channel. */
export function createPlaybackRing(capacity: number, initialFrames = 0): PlaybackRing {
  requireInteger(capacity, 1, 65536, 'Ring capacity')
  requireInteger(initialFrames, 0, capacity, 'Initial occupancy')
  return { capacity, readCursor: 0, writeCursor: initialFrames }
}

export function inspectPlaybackRing(ring: PlaybackRing) {
  const { capacity, readCursor, writeCursor } = ring
  const occupancy = writeCursor - readCursor
  return {
    capacity, occupancy,
    readLocation: readCursor % capacity, writeLocation: writeCursor % capacity,
    occupiedSpans: ringSpans(readCursor, occupancy, capacity),
  }
}

/** Either discard or return the unwritten suffix to the caller. Unread frames are preserved. */
export function writePlaybackRing(ring: PlaybackRing, requested: number, policy: OverflowPolicy) {
  requireInteger(requested, 0, Number.MAX_SAFE_INTEGER, 'Write request')
  if (policy !== 'drop-newest' && policy !== 'backpressure') throw new RangeError('Unknown overflow policy')
  const { capacity, occupancy } = inspectPlaybackRing(ring)
  const written = Math.min(requested, capacity - occupancy)
  const writeCursor = ring.writeCursor + written
  if (!Number.isSafeInteger(writeCursor)) throw new RangeError('Ring cursor exceeds the safe integer limit')
  return {
    after: { ...ring, writeCursor },
    requested, written, spans: ringSpans(ring.writeCursor, written, capacity),
    dropped: policy === 'drop-newest' ? requested - written : 0,
    deferred: policy === 'backpressure' ? requested - written : 0,
  }
}

/** Fill every requested output slot. The final partial callback plays through. */
export function readPlaybackRing(ring: PlaybackRing, requested: number, policy: UnderrunPolicy, upstreamEnded = false) {
  requireInteger(requested, 0, Number.MAX_SAFE_INTEGER, 'Read request')
  if (policy !== 'play-partial' && policy !== 'wait-for-full') throw new RangeError('Unknown underrun policy')
  const { occupancy } = inspectPlaybackRing(ring)
  const short = requested > occupancy
  const played = short && !upstreamEnded && policy === 'wait-for-full' ? 0 : Math.min(requested, occupancy)
  const silence = requested - played
  return {
    after: { ...ring, readCursor: ring.readCursor + played },
    requested, played, spans: ringSpans(ring.readCursor, played, ring.capacity),
    silence, underrunFrames: upstreamEnded ? 0 : silence, tailPaddingFrames: upstreamEnded ? silence : 0,
    held: short && !upstreamEnded && policy === 'wait-for-full' ? occupancy : 0,
  }
}

export interface PlaybackDeviceSettings {
  sampleRate: number
  capacity: number
  prefill: number
  producerBlockFrames: number
  callbackFrames: number
  producerPpm: number
  devicePpm: number
  producerJitterUs: number
  producerBlocks: number
  maxCallbacks: number
  overflow: OverflowPolicy
  underrun: UnderrunPolicy
}

export const playbackDeviceDefaults: PlaybackDeviceSettings = {
  sampleRate: 48000, capacity: 960, prefill: 480, producerBlockFrames: 480, callbackFrames: 480,
  producerPpm: 0, devicePpm: 0, producerJitterUs: 0, producerBlocks: 12, maxCallbacks: 40,
  overflow: 'drop-newest', underrun: 'play-partial',
}

const partsPerMillion = 1_000_000
const microsecondsSquared = 1_000_000_000_000n
const jitterPattern = [1, -1, 0, -1, 1, 0] as const

function callbackTimeUs(event: number, frames: number, rateMicroHz: bigint) {
  const numerator = BigInt(event) * BigInt(frames) * microsecondsSquared
  return Number((numerator + rateMicroHz - 1n) / rateMicroHz)
}

export interface PlaybackWriteEvent extends Omit<ReturnType<typeof writePlaybackRing>, 'after'> {
  timeUs: number
  sourceBlock: number
  retry: boolean
}

export interface PlaybackCallback {
  number: number
  timeUs: number
  beforeRead: PlaybackRing
  read: ReturnType<typeof readPlaybackRing>
  writes: readonly PlaybackWriteEvent[]
  pendingFrames: number
  upstreamEnded: boolean
}

/** Timestamp producer and callback events on a shared monotonic µs grid, rounding each deadline up. */
export function simulatePlaybackDevice(settings: PlaybackDeviceSettings) {
  const {
    sampleRate, capacity, prefill, producerBlockFrames, callbackFrames, producerPpm, devicePpm,
    producerJitterUs, producerBlocks, maxCallbacks, overflow, underrun,
  } = settings
  requireInteger(sampleRate, 8000, 384000, 'Nominal PCM rate')
  requireInteger(producerBlockFrames, 1, 65536, 'Producer block size')
  requireInteger(callbackFrames, 1, 65536, 'Callback size')
  requireInteger(producerPpm, -500000, 500000, 'Producer speed')
  requireInteger(devicePpm, -500000, 500000, 'Device speed')
  requireInteger(producerBlocks, 0, 256, 'Producer block count')
  requireInteger(maxCallbacks, 1, 256, 'Callback limit')
  const initial = createPlaybackRing(capacity, prefill)
  if (overflow !== 'drop-newest' && overflow !== 'backpressure') throw new RangeError('Unknown overflow policy')
  if (underrun !== 'play-partial' && underrun !== 'wait-for-full') throw new RangeError('Unknown underrun policy')
  if (underrun === 'wait-for-full' && callbackFrames > capacity) {
    throw new RangeError('Wait-for-full needs room for one complete callback')
  }

  const producerRate = BigInt(sampleRate) * BigInt(partsPerMillion + producerPpm)
  const deviceRate = BigInt(sampleRate) * BigInt(partsPerMillion + devicePpm)
  // A swing between +/- jitter must be shorter than the nominal producer interval.
  const maxJitterUs = Math.floor((callbackTimeUs(1, producerBlockFrames, producerRate) - 1) / 2)
  requireInteger(producerJitterUs, 0, maxJitterUs, 'Producer jitter')
  const producerTimeUs = (event: number) => callbackTimeUs(event, producerBlockFrames, producerRate)
    + jitterPattern[(event - 1) % jitterPattern.length] * producerJitterUs
  const deviceRateHz = Number(deviceRate) / partsPerMillion
  const callbacks: PlaybackCallback[] = []
  const totals = { sourceFrames: prefill, written: prefill, played: 0, dropped: 0, underrunFrames: 0, tailPaddingFrames: 0 }
  let ring = initial
  let event = 1
  let block = 0
  let pendingFrames = 0
  let finished = producerBlocks === 0 && prefill === 0

  for (let number = 1; number <= maxCallbacks && !finished; number++) {
    const timeUs = callbackTimeUs(number, callbackFrames, deviceRate)
    const writes: PlaybackWriteEvent[] = []
    while ((pendingFrames > 0 || block < producerBlocks) && producerTimeUs(event) <= timeUs) {
      if (event > 8192) throw new RangeError('A trace can inspect at most 8192 producer attempts')
      const retry = pendingFrames > 0
      if (!retry) {
        block++
        totals.sourceFrames += producerBlockFrames
      }
      const { after, ...write } = writePlaybackRing(ring, retry ? pendingFrames : producerBlockFrames, overflow)
      ring = after
      pendingFrames = write.deferred
      totals.written += write.written
      totals.dropped += write.dropped
      writes.push({ ...write, retry, sourceBlock: block, timeUs: producerTimeUs(event) })
      event++
    }
    const upstreamEnded = block === producerBlocks && pendingFrames === 0
    const beforeRead = ring
    const read = readPlaybackRing(ring, callbackFrames, underrun, upstreamEnded)
    ring = read.after
    totals.played += read.played
    totals.underrunFrames += read.underrunFrames
    totals.tailPaddingFrames += read.tailPaddingFrames
    callbacks.push({ number, timeUs, beforeRead, read, writes, pendingFrames, upstreamEnded })
    finished = upstreamEnded && ring.readCursor === ring.writeCursor
  }
  return { initial, callbacks, totals, finished, deviceRateHz }
}
