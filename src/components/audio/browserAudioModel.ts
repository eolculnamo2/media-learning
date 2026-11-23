import { rescaleTicks, timeBase } from '../../data/exactRational.ts'
import { createPlaybackRing, inspectPlaybackRing, readPlaybackRing, writePlaybackRing } from './audioPlaybackModel.ts'

export const browserAudioArchitecture = {
  native: {
    title: 'Native media element', route: '/audio/audio-decoding-and-playback#decoder-setup', link: 'Decoder setup and playback',
    stages: [
      ['App', 'Choose a resource URL, tracks, and playback controls. Handle play() rejection and media events.'],
      ['Fetch and demux', 'The browser loads container bytes, parses tracks, and keeps its own encoded buffers.'],
      ['Decode and sync', 'The browser configures codecs and schedules tracks on the media element timeline. Read currentTime and buffered on the element.'],
      ['OS and device', 'The browser submits output through the OS. The device consumes frames on its output clock.'],
    ],
  },
  mse: {
    title: 'Media Source Extensions', route: '/browser-dash-mse', link: 'Browser DASH and MSE',
    stages: [
      ['App', 'Choose a representation, fetch segments, and maintain an append/remove queue and a buffered range budget.'],
      ['SourceBuffer', 'The app appends initialization and media segments. The browser parses the declared byte stream and updates coded-frame ranges.'],
      ['Media element', 'The browser chooses decode/presentation timing from the buffered tracks. The media element still provides playback, seek, and A/V sync.'],
      ['OS and device', 'The browser renders and submits output to the OS. The app observes buffered media and element playback time.'],
    ],
  },
  custom: {
    title: 'WebCodecs and Web Audio', route: '/webcodecs#api-pipelines', link: 'WebCodecs API pipelines',
    stages: [
      ['App and demuxer', 'The app fetches container bytes, extracts access units and codec setup, and keeps timing and layout metadata.'],
      ['WebCodecs', 'AudioDecoder returns PCM asynchronously. The app bounds pending work, drains on EOS, and manages all resources.'],
      ['Web Audio graph', 'The app converts PCM, supplies the bounded worklet queue, and maps audio render frames to media time and video deadlines.'],
      ['OS and device', 'The browser renders the graph and submits output through the OS. Output timestamp estimates relate graph time to a monotonic clock.'],
    ],
  },
} as const

export type BrowserAudioPath = keyof typeof browserAudioArchitecture

const sourceRate = 44100
const sourceFrames = 1024
const contextRate = 48000
const quantum = 128
const capacity = 2048

export const browserAudioRates = { sourceRate, sourceFrames, contextRate, quantum, capacity }
const sourceBase = timeBase(1n, BigInt(sourceRate))
const microsecondBase = timeBase(1n, 1000000n)
const contextBase = timeBase(1n, BigInt(contextRate))

export function browserAudioSpan(firstTick: bigint, endTick: bigint) {
  if (endTick < firstTick) throw new RangeError('The end tick precedes the first tick')
  const round = 'nearest-away'
  const startUs = rescaleTicks(firstTick, sourceBase, microsecondBase, round).ticks
  const endUs = rescaleTicks(endTick, sourceBase, microsecondBase, round).ticks
  const firstContextFrame = rescaleTicks(firstTick, sourceBase, contextBase, round).ticks
  const endContextFrame = rescaleTicks(endTick, sourceBase, contextBase, round).ticks
  return { startUs, endUs, durationUs: endUs - startUs, firstContextFrame, contextFrames: endContextFrame - firstContextFrame }
}

/** A finite modeled PCM span. Its converted count is a grid mapping, independent of a converter's block latency. */
export function browserWorkletTrace(late: boolean) {
  const firstTick = 44100n + 1024n
  const endTick = firstTick + BigInt(sourceFrames)
  const span = browserAudioSpan(firstTick, endTick)
  const initial = createPlaybackRing(capacity)
  const earlyRead = late ? readPlaybackRing(initial, quantum, 'play-partial') : undefined
  const written = writePlaybackRing(earlyRead?.after ?? initial, Number(span.contextFrames), 'backpressure')
  const read = readPlaybackRing(written.after, quantum, 'play-partial')
  const renderFrame = late ? quantum : 0
  const base = {
    occupancy: 0, rendered: 0, underrun: 0, renderFrame: 0,
  }
  const stages = [
    { ...base, name: 'Demux', tone: 'packaged', detail: `Track PTS ${firstTick} through ${endTick} on the 1/${sourceRate} s grid. Keep the AAC AudioSpecificConfig and speaker layout from the demuxer.` },
    { ...base, name: 'Chunk', tone: 'encoded', detail: `EncodedAudioChunk timestamp ${span.startUs} µs · duration ${span.durationUs} µs. Rescale both ends, then subtract. Submit in decode order.` },
    { ...base, name: 'Decode', tone: 'encoded', detail: 'A submitted request can still be pending. Count decoded frames or buffered duration independently of decodeQueueSize.' },
    { ...base, name: 'Copy PCM', tone: 'pcm', detail: `Output AudioData has ${sourceFrames} frames per channel at ${sourceRate} Hz. Copy two float planes (${sourceFrames * 2 * 4} bytes), then close AudioData.` },
    { ...base, name: 'Convert', tone: 'pcm', detail: `Map the interval onto the ${contextRate} Hz grid: ${span.contextFrames} output frames. Keep resampling phase and history across blocks. This step shows the interval budget after conversion and drain.` },
  ]
  if (earlyRead) stages.push({
    ...base, name: 'Miss deadline', tone: 'error', underrun: earlyRead.silence, renderFrame: quantum,
    detail: `The first quantum finds an empty ring. It writes ${earlyRead.silence} silent frames per channel and the render clock advances.`,
  })
  stages.push(
    { ...base, name: 'Queue', tone: 'pcm', occupancy: inspectPlaybackRing(written.after).occupancy,
      underrun: earlyRead?.silence ?? 0, renderFrame, detail: `Write ${written.written} context-rate frames. Hold the block upstream if it cannot fit and constrain pending decode work.` },
    { ...base, name: 'Render', tone: 'pcm', occupancy: inspectPlaybackRing(read.after).occupancy, rendered: read.played,
      underrun: earlyRead?.silence ?? 0, renderFrame: renderFrame + quantum,
      detail: `process() pulls ${read.played} PCM frames per channel. This FIFO resumes at graph frame ${renderFrame}; the application must retain or re-anchor the media mapping for sync.` },
  )
  return stages
}
