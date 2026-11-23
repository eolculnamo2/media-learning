import { rescaleTicks, timeBase } from '../../data/exactRational.ts'
import type { TimeBase } from '../../data/exactRational.ts'
import { aacSampleRate, aacUnitSamples } from './audioStreamingModel.ts'
import { fixedUnitTrimTimeline } from './audioTrimModel.ts'
import { audioUnitId } from './audioUnits.ts'
import type { AudioUnitId } from './audioUnits.ts'
import { createAudioResampler } from './audioResamplingModel.ts'
import { createCaptureFifo, finishCaptureFifo, pushCaptureBlock } from './captureFifo.ts'
import { channelPermutation, matrixPresets, mixChannelFrame, speakerLayouts } from './channelModel.ts'
import { resolveMovieFragments } from './mp4FragmentModel.ts'
import { channelCount, pcmMetrics, quantizeSignedPcm, sampleFrameCount, sampleRateHz } from './pcmModel.ts'
import type { SampleFormat } from './pcmModel.ts'

const audioRate = Number(aacSampleRate)
const float32: SampleFormat = { kind: 'float', storageBits: 32 }
const signed16: SampleFormat = { kind: 'signed', validBits: 16, storageBits: 16 }
const stereo = speakerLayouts.waveStereo.order
const surround = speakerLayouts.waveBack51.order
const lead = 1024n
const programFrames = 1472n
const trim = fixedUnitTrimTimeline(programFrames, lead, aacUnitSamples)

interface Timing {
  base: TimeBase
  pts: bigint
  dts?: bigint
  duration: bigint
}

interface AudioDescription {
  rate: number
  layout: readonly string[]
}

interface PcmItem extends AudioDescription {
  kind: 'pcm'
  id: AudioUnitId<'pcm-block'>
  tag: string
  format: 'f32 planar' | 's16le packed'
  timing: Timing
  frames: bigint
  bytes: bigint
  values: readonly number[]
}

interface PacketItem {
  kind: 'encoded'
  id: AudioUnitId<'packet'>
  tag: string
  codec: string
  timing: Timing
  bytes: bigint
  audio?: AudioDescription
}

interface ContainerItem {
  kind: 'packaged'
  format: string
  items: readonly (PacketItem | PcmItem)[]
  note: string
}

interface VideoItem {
  kind: 'video'
  tag: string
  format: string
  timing: Timing
  bytes: bigint
}

export type ProcessingItem = PcmItem | PacketItem | ContainerItem | VideoItem

const nodeDetails = {
  source: ['Read input', 'Source', 'The reader owns the file and hands out data or packet references.'],
  capture: ['Capture PCM', 'PCM', 'Copy or retain the device buffer before the driver reuses it.'],
  demux: ['Demux', 'Packets', 'The demuxer owns stream metadata. The consumer releases each packet reference after use.'],
  select: ['Select audio', 'Packets', 'Pass the retained audio packet reference and release the excluded video packet reference.'],
  decode: ['Decode audio', 'Codec', 'Submit a packet reference and release the caller’s copy when accepted. Release each returned PCM frame after consumption.'],
  trim: ['Trim PCM', 'PCM', 'Pass the retained sample range with a reference to its backing PCM or copy the range.'],
  resample: ['Resample', 'PCM', 'The resampler retains filter history. The caller owns emitted PCM blocks.'],
  mix: ['Mix channels', 'PCM', 'Read the source channels and write a new PCM block with one value per output channel and frame.'],
  remap: ['Remap channels', 'PCM', 'Reorder PCM planes or copy values into the required order and update the layout metadata.'],
  measure: ['Measure loudness', 'PCM', 'The meter accumulates statistics. The source remains available for a second read.'],
  gain: ['Apply gain', 'PCM', 'Write scaled PCM into a new buffer or update a writable buffer in place.'],
  pack: ['Pack PCM', 'PCM', 'Quantize into a separate byte buffer. WAVE owns file framing and sample format metadata.'],
  fifo: ['Encoder input FIFO', 'PCM', 'The FIFO copies or holds references to unsubmitted PCM. Submitted blocks have separate lifetimes.'],
  encode: ['Encode audio', 'Codec', 'The encoder retains any input it needs. The caller receives and releases packet references.'],
  copy: ['Stream copy', 'Packets', 'Transfer or retain a packet reference. Rescale metadata to the destination time base.'],
  decodeVideo: ['Decode video', 'Codec', 'The decoder may retain references for frame prediction and reordering. The consumer owns each returned raw-frame reference.'],
  encodeVideo: ['Encode video', 'Codec', 'The encoder retains lookahead or reference frames as needed. The muxer receives encoded packet references.'],
  mux: ['Mux', 'Container', 'Submit references according to the muxing API’s ownership contract. The muxer owns its interleave queue and writes container bytes.'],
  sink: ['Write PCM', 'PCM', 'The sink consumes whole sample frames and releases the input PCM reference.'],
} as const

export type ProcessingNode = keyof typeof nodeDetails
export const processingNodes = nodeDetails

interface BufferEvidence {
  before: bigint
  after: bigint
  capacity?: bigint
  unit: 'PCM frames' | 'input PCM frames' | 'output PCM frames' | 'audio packets' | 'video frames' | 'packets' | 'clips'
}

interface ProcessingStep {
  node: ProcessingNode
  event: string
  state: string
  latency: string
  input: readonly ProcessingItem[]
  output: readonly ProcessingItem[]
  buffer?: BufferEvidence
  from: number[]
}

function trace() {
  const steps: ProcessingStep[] = []
  const producers = new Map<ProcessingItem, number>()
  return {
    steps,
    add(node: ProcessingNode, event: string, state: string, latency: string, input: readonly ProcessingItem[] = [], output: readonly ProcessingItem[] = [], buffer?: BufferEvidence) {
      const from = [...new Set(input.flatMap(item => {
        const producer = producers.get(item)
        return producer === undefined ? [] : [producer]
      }))]
      if (buffer && buffer.before > 0n) {
        const previous = steps.findLastIndex(step => step.node === node)
        if (previous >= 0 && !from.includes(previous)) from.push(previous)
      }
      steps.push({ node, event, state, latency, input, output, buffer, from })
      for (const item of output) producers.set(item, steps.length - 1)
    },
  }
}

type Trace = ReturnType<typeof trace>

function buffer(before: bigint, after: bigint, unit: BufferEvidence['unit'], capacity?: bigint): BufferEvidence {
  return { before, after, unit, capacity }
}

function pcm(tag: string, start: bigint, frames: bigint, rate = audioRate, layout: readonly string[] = stereo, values: readonly number[] = [0.4, -0.2], index = 0n, packed = false): PcmItem {
  const bytes = pcmMetrics(sampleFrameCount(frames), sampleRateHz(rate), channelCount(layout.length), packed ? signed16 : float32).totalBytes
  return {
    kind: 'pcm', id: audioUnitId('pcm-block', index), tag, rate, layout, frames, values, bytes,
    format: packed ? 's16le packed' : 'f32 planar', timing: { base: timeBase(1n, BigInt(rate)), pts: start, duration: frames },
  }
}

function aacPackets(prefix: string, pts = -lead): PacketItem[] {
  return Array.from({ length: Number(trim.accessUnits) }, (_, index) => {
    const start = pts + BigInt(index) * aacUnitSamples
    return {
      kind: 'encoded', id: audioUnitId('packet', BigInt(index)), tag: `${prefix} A${index}`,
      codec: 'AAC-LC', audio: { rate: audioRate, layout: stereo }, bytes: [233n, 257n, 211n][index],
      timing: { base: timeBase(1n, aacSampleRate), pts: start, dts: start, duration: aacUnitSamples },
    }
  })
}

const inputVideo: PacketItem = {
  kind: 'encoded', id: audioUnitId('packet', 0n), tag: 'Source V0', codec: 'H.264', bytes: 2400n,
  timing: { base: timeBase(1n, 90000n), pts: 0n, dts: 0n, duration: 3000n },
}

function container(format: string, items: ContainerItem['items'], note: string): ContainerItem {
  return { kind: 'packaged', format, items, note }
}

function openFile(result: Trace, source: ContainerItem, items: readonly ProcessingItem[]) {
  result.add('source', 'Open input', 'Open the byte source and read stream descriptions.', 'Input read time depends on storage and probe size.', [], [source])
  result.add('demux', 'Extract packet references', 'Resolve stream configuration, packet boundaries and timestamps. The displayed packets are a finite fixture.', 'An input may require read-ahead before a complete packet is available.', [source], items)
}

function decodeAudio(result: Trace, packets: readonly PacketItem[]) {
  const primingAndBody = pcm('Program A · decoded first two blocks', 0n, 2048n)
  const trailing = pcm('Program A · decoded tail', 2048n, 1024n, audioRate, stereo, [0.24, -0.12], 1n)
  const retained = pcm('Program A · presented PCM', 0n, trim.presented.end)
  result.add('decode', 'Submit packets and receive available PCM', 'The model yields two output blocks as one range and holds the last packet-equivalent in codec state.', 'One coded unit is held until more input or drain in this model. 1,024 / 48,000 ≈ 21.33 ms.', packets, [primingAndBody], buffer(0n, 1n, 'audio packets', 1n))
  result.add('decode', 'Drain decoder', 'Signal end of input, then receive the delayed output and observe EOF.', 'Emits the last modeled block without a new source interval.', [], [trailing], buffer(1n, 0n, 'audio packets', 1n))
  result.add('trim', 'Apply source presentation trim', `Keep decoded coordinates [${trim.retained.start}, ${trim.retained.end}). Discard ${trim.frontDiscard} front and ${trim.endDiscard} trailing frames. Output PTS follows the presented zero origin.`, 'The trace joins the two ranges for inspection. Metadata can permit trimming incrementally.', [primingAndBody, trailing], [retained])
  return retained
}

function collectPcm(result: Trace, blocks: readonly PcmItem[], live = false) {
  let fifo = createCaptureFifo(aacUnitSamples)
  const submissions: PcmItem[] = []
  const latency = 'A full submission requires 1,024 frames (21.33 ms at 48 kHz). Scheduling delay depends on when each block arrives.'
  for (const block of blocks) {
    if (live) {
      result.add('capture', `Read device block ${block.id.index}`, 'The device supplies packed signed PCM at its capture-clock position. Convert to float on intake and own the new PCM block.', `${block.frames} capture frames arrive together after their device interval. Driver and OS delays are outside the model.`, [], [block])
    }
    const pushed = pushCaptureBlock(fifo, block.frames)
    const output = pushed.submissions.map(submission => {
      const spans = submission.sources.map(span => `block ${span.block.index}[${span.blockOffset}, ${span.blockOffset + span.frames})`).join(' + ')
      return pcm(`Submission ${submission.index} · ${spans}`, submission.startFrame, submission.actualFrames, audioRate, stereo, [0.4, -0.2], submission.index)
    })
    result.add('fifo', `Queue PCM block ${block.id.index}`, `Received ${block.frames} frames. ${output.length ? 'Submit whole regions and carry the remainder.' : 'Wait for enough data to submit a whole region.'}`, latency, [block], output, buffer(fifo.pendingFrames, pushed.after.pendingFrames, 'PCM frames', aacUnitSamples - 1n))
    fifo = pushed.after
    submissions.push(...output)
  }
  if (live) result.add('capture', 'Stop capture', 'The input device produces no further blocks. Existing FIFO data stays available.', 'Device stop adds no modeled PCM time.')
  const finished = finishCaptureFifo(fifo, 'pad')
  const output = finished.submissions.map(submission => pcm(`Submission ${submission.index} · ${submission.actualFrames} program + ${submission.paddingFrames} zero frames`, submission.startFrame, submission.actualFrames + submission.paddingFrames, audioRate, stereo, [0.24, -0.12], submission.index))
  result.add('fifo', 'Finish PCM submissions', `${fifo.pendingFrames} residual program frames. Pad this final submission to the configured size before signaling encoder EOF.`, 'Padding adds coded duration. It does not wait on a stopped source.', [], output, buffer(fifo.pendingFrames, finished.after.pendingFrames, 'PCM frames', aacUnitSamples - 1n))
  return [...submissions, ...output]
}

function encodeAudio(result: Trace, input: readonly PcmItem[]) {
  const packets = aacPackets('New')
  result.add('encode', 'Submit PCM and receive available packets', 'The encoding model emits two packets. It uses a fixed 1,024-frame priming region and retains the final access unit for drain.', 'Modeled lead: 1,024 PCM frames. Submission size, lookahead and time to first output are separate quantities.', input, packets.slice(0, -1), buffer(0n, 1n, 'audio packets', 1n))
  result.add('encode', 'Drain encoder', `After the final padded submission, send end of input and receive the final packet. Preserve the intended ${programFrames} frames through trim metadata.`, 'No new PCM time. Encoded output from previously submitted data continues until EOF.', [], packets.slice(-1), buffer(1n, 0n, 'audio packets', 1n))
  return packets
}

function muxMp4(result: Trace, packets: readonly PacketItem[], format = 'MP4') {
  result.add('mux', 'Write packets and finish output', `Interleave by stream timing where applicable. Finalize after all producers have drained. Store the modeled audio presentation interval of ${programFrames} frames.`, 'Interleave latency depends on when each stream supplies packets. The snapshot collapses writes and finalization into one event.', packets, [container(format, packets, `Audio presentation [0, ${programFrames}) sample frames. Packet times use each stream’s own units before mux-origin adjustment.`)])
}

function transcode(withVideo: boolean) {
  const result = trace()
  const sourceAudio = aacPackets('Source')
  const source = withVideo ? [...sourceAudio, inputVideo] : sourceAudio
  openFile(result, container('MP4', source, 'AAC configuration and trim come from the source track. Shown packet times use the demuxed program origin.'), source)
  const decoded = decodeAudio(result, sourceAudio)
  const packets = encodeAudio(result, collectPcm(result, [decoded]))
  if (!withVideo) {
    muxMp4(result, packets)
    return result.steps
  }
  const picture: VideoItem = {
    kind: 'video', tag: 'V0 · decoded picture', format: '1280 × 720 yuv420p', bytes: 1280n * 720n * 3n / 2n, timing: inputVideo.timing,
  }
  const outputVideo: PacketItem = { ...inputVideo, tag: 'New V0', codec: 'HEVC', bytes: 1640n }
  result.add('decodeVideo', 'Decode tagged video packet', 'The modeled first picture is ready. Video has a separate decoder and stream time base.', 'This intra picture has no modeled reorder delay.', [inputVideo], [picture], buffer(0n, 0n, 'video frames'))
  result.add('encodeVideo', 'Submit picture and drain video', 'The modeled encoder emits the HEVC packet at EOF. The audio packet path has already drained in this inspection order.', 'One picture is available at drain. The lab compresses video scheduling into one event.', [picture], [outputVideo], buffer(1n, 0n, 'video frames', 1n))
  muxMp4(result, [...packets, outputVideo], 'A/V MP4')
  return result.steps
}

function convertRate() {
  const result = trace()
  const inputRate = 44100
  const methods = stereo.map(() => createAudioResampler({ inputRateHz: inputRate, outputRateHz: audioRate, method: 'windowedSinc' }))
  const inputCount = 441
  const blocks = [0, 1].map(index => {
    const start = BigInt(index * inputCount)
    return pcm(`Program R · input block ${index}`, start, BigInt(inputCount), inputRate, stereo, [0.4, -0.2], BigInt(index))
  })
  const converted: PcmItem[] = []
  for (const block of blocks) {
    result.add('source', `Read ${block.frames} input frames`, 'Deliver the next contiguous PCM block at 44.1 kHz.', '441 input frames cover 10 ms of media.', [], [block])
    const before = methods[0].snapshot()
    const planes = methods.map((resampler, channel) => resampler.push(Array(inputCount).fill(block.values[channel])))
    const after = methods[0].snapshot()
    const output = pcm(`Program R · output block ${block.id.index}`, BigInt(before.emitted), BigInt(planes[0].length), audioRate, stereo, planes.map(plane => plane[0]), block.id.index)
    converted.push(output)
    result.add('resample', 'Push contiguous PCM', `Carry the shared phase ${after.index} + ${after.phase}/${after.phaseDenominator} input frames and ${after.historyFrames} input frames of history. The ratio is 160/147.`, 'A 24-input-frame right-hand support takes up to 24 / 44,100 s ≈ 0.544 ms from the output center, before block scheduling.', [block], [output], buffer(BigInt(before.delayedOutputFrames), BigInt(after.delayedOutputFrames), 'output PCM frames'))
  }
  const before = methods[0].snapshot()
  const tail = methods.map(method => method.flush())
  const output = pcm('Program R · final output', BigInt(before.emitted), BigInt(tail[0].length), audioRate, stereo, tail.map(plane => plane[0]), 2n)
  converted.push(output)
  result.add('resample', 'Drain resampler', 'Extend support with zeros at EOF, emit the final eligible output centers, and release filter history.', 'The final output centers retain their original timestamps. No additional program interval is appended.', [], [output], buffer(BigInt(before.delayedOutputFrames), BigInt(methods[0].snapshot().delayedOutputFrames), 'output PCM frames'))
  result.add('sink', 'Write converted PCM in PTS order', '882 input frames and 960 output frames both cover 20 ms. The final center still falls inside the source interval.', 'The output sink adds no buffering in this model.', converted)
  return result.steps
}

function changeChannels(remap: boolean) {
  const result = trace()
  const input = pcm('Program C · original channel frame', 0n, 480n, audioRate, surround, [0.4, -0.2, 0.3, 0.8, 0.1, -0.1])
  result.add('source', 'Read 5.1 PCM', 'The input block has six named planes. The inspector displays their first frame.', '480 sample frames represent 10 ms.', [], [input])
  const layout = remap ? speakerLayouts.opus51.order : stereo
  const permutation = remap ? channelPermutation(input.layout, layout) : []
  const samples = remap ? permutation.map(index => input.values[index])
    : mixChannelFrame(input.values, matrixPresets.surround51.matrix).map(sample => sample.raw)
  const output = pcm(remap ? 'Program C · reordered frame' : 'Program C · stereo downmix', 0n, input.frames, audioRate, layout, samples)
  result.add(remap ? 'remap' : 'mix', remap ? 'Change storage order' : 'Apply 5.1 → stereo matrix', remap
    ? `Output slots read source slots [${permutation.join(', ')}] (zero-based). LFE remains 0.8 in its new slot.`
    : 'Each output sums its front channel plus 0.7071 × center and 0.7071 × the corresponding surround. This matrix drops LFE and uses unit output gain.',
  'One output frame per input frame. No sample history or lookahead for this operation.', [input], [output], buffer(0n, 0n, 'PCM frames'))
  result.add('sink', 'Write the new PCM layout', 'Preserve the frame count, PTS and sample rate. Store the output channel count and order with the stream.', 'The model writes the complete block as soon as it is available.', [output])
  return result.steps
}

function remux() {
  const result = trace()
  const source = aacPackets('Copied', aacSampleRate)[0]
  openFile(result, container('MP4', [source], 'Tagged sample from an AAC track at media time 1 s.'), [source])
  const base = timeBase(1n, 1000n)
  const start = rescaleTicks(source.timing.pts, source.timing.base, base, 'nearest-away').ticks
  const end = rescaleTicks(source.timing.pts + source.timing.duration, source.timing.base, base, 'nearest-away').ticks
  const copied: PacketItem = { ...source, timing: { base, pts: start, dts: start, duration: end - start } }
  result.add('copy', 'Forward the same AAC payload', `Payload tag, byte count and codec stay fixed. Round both boundaries to the nearest output tick: 1,000 to 1,021 ms. This represents packet timing. The encoded unit still covers ${aacUnitSamples} PCM frames.`, 'No codec or PCM buffering. Copy may still wait on input I/O and muxer interleaving.', [source], [copied], buffer(0n, 0n, 'packets'))
  result.add('mux', 'Package the copied packet', 'Write Matroska framing and codec configuration. The millisecond end has a rounding error of −⅓ ms relative to the original AAC interval.', 'This single-stream snapshot needs no cross-stream interleave wait.', [copied], [container('Matroska', [copied], 'Same tagged AAC bytes within a different container. Listed DTS is mux-side packet metadata. The Matroska block carries a presentation timestamp.')])
  return result.steps
}

function liveCapture() {
  const result = trace()
  const first = pcm('Capture block 0', 0n, 640n)
  const second = pcm('Capture block 1', 640n, 640n, audioRate, stereo, [0.24, -0.12], 1n)
  const third = pcm('Capture block 2', 1280n, 192n, audioRate, stereo, [0.24, -0.12], 2n)
  const packets = encodeAudio(result, collectPcm(result, [first, second, third], true))
  const firstByte = 256n
  const endByte = firstByte + packets.reduce((sum, packet) => sum + packet.bytes, 0n)
  const fragment = resolveMovieFragments([{
    offset: 128n, sequence: 1,
    tracks: [{ trackId: 1, decodeTime: 0n, defaultBaseIsMoof: true, defaults: { duration: aacUnitSamples },
      runs: [{ dataOffset: firstByte - 128n, samples: packets.map(packet => ({ size: packet.bytes })) }] }],
  }], new Map([[1, { timescale: aacSampleRate }]]), [{ start: firstByte, end: endByte }])[0]
  const track = fragment.tracks[0]
  const samples = track.runs[0].samples
  const mediaPackets = packets.map((packet, index) => ({ ...packet, timing: { ...packet.timing, pts: samples[index].pts, dts: samples[index].dts } }))
  result.add('mux', 'Close the final media fragment', `Write modeled moof/mdat for ${packets.length} samples. Rebase media DTS from ${packets[0].timing.dts} to tfdt=${track.decodeTime}. Keep decoded coordinates [${trim.retained.start}, ${trim.retained.end}) as the intended presentation.`,
    'The finite run closes after encoder drain. A continuous publisher chooses when to cut and publish earlier fragments.', packets,
    [container('Fragmented MP4', mediaPackets, `Modeled payload offsets ${samples.map(sample => `[${sample.bytes.start}, ${sample.bytes.end})`).join(', ')} bytes. The init segment carries track configuration.`)], buffer(BigInt(packets.length), 0n, 'audio packets'))
  return result.steps
}

function writeWave(result: Trace, input: PcmItem) {
  const codes = input.values.map(value => quantizeSignedPcm(value, 16).code)
  const packed = pcm(input.tag, input.timing.pts, input.frames, input.rate, input.layout, codes, input.id.index, true)
  result.add('pack', 'Quantize and interleave', 'Round and saturate to signed 16-bit words. Store each pair as left then right, with two little-endian bytes per word. This example omits dither.', 'Immediate, one packed sample frame per float frame.', [input], [packed])
  result.add('mux', 'Write stereo WAVE', 'Describe the PCM rate and block alignment in fmt and write the packed bytes to data.', 'Finalize the file’s size fields when all PCM has been written.', [packed], [container('WAVE', [packed], `data payload: ${packed.bytes} bytes. File framing is additional.`)])
}

function audioOnly() {
  const result = trace()
  const packets = aacPackets('Source')
  openFile(result, container('A/V MP4', [...packets, inputVideo], 'The source has audio and video tracks. Shown audio packet times use the demuxed program origin.'), [...packets, inputVideo])
  result.add('select', 'Select the audio track', 'Keep the AAC packet references and its trim metadata. Release video V0 before any video decode.', 'Routing adds no modeled media delay.', [...packets, inputVideo], packets)
  writeWave(result, decodeAudio(result, packets))
  return result.steps
}

function loudness() {
  const result = trace()
  const input = pcm('Program L · source PCM', 0n, 1440000n)
  const measuredLufs = -27
  const measuredDbtp = -6
  const targetLufs = -23
  const ceilingDbtp = -1
  const gainDb = targetLufs - measuredLufs
  const scale = 10 ** (gainDb / 20)
  result.add('source', 'Read the first pass', 'Open a replayable 30 s stereo PCM program. The integrated loudness and true-peak inputs are supplied as fixture measurements.', 'Whole-program analysis gates the start of a two-pass rewrite.', [], [input])
  result.add('measure', 'Measure and choose gain', `Measured ${measuredLufs} LUFS and ${measuredDbtp} dBTP. Target ${targetLufs} LUFS gives ${gainDb > 0 ? '+' : ''}${gainDb} dB. Predicted peak is ${measuredDbtp + gainDb} dBTP against a ${ceilingDbtp} dBTP ceiling.`, 'Complete the first pass before applying a fixed gain. Re-read the source rather than retaining a full copy in memory.', [input], [input])
  const scaled = pcm('Program L · gain applied', 0n, input.frames, input.rate, input.layout, input.values.map(value => value * scale))
  result.add('gain', 'Apply constant gain on the second pass', `Multiply each PCM sample by 10^(${gainDb}/20) ≈ ${scale.toFixed(5)}. No peak limiter is needed under these modeled measurements.`, 'Constant sample gain adds no lookahead after the analysis pass.', [input], [scaled], buffer(0n, 0n, 'PCM frames'))
  writeWave(result, scaled)
  return result.steps
}

export const processingPresets = {
  transcode: { label: 'Decode and encode audio', describe: 'Trace an AAC program through PCM and a new AAC encode.', run: () => transcode(false) },
  resample: { label: 'Resample 44.1 → 48 kHz', describe: 'Follow split input blocks, shared filter history, and the delayed tail.', run: convertRate },
  mix: { label: 'Mix 5.1 → stereo', describe: 'Apply a channel matrix and compare scalar values at one sample frame.', run: () => changeChannels(false) },
  remap: { label: 'Remap 5.1 channel order', describe: 'Keep the six speaker values and change their stored slots.', run: () => changeChannels(true) },
  av: { label: 'Transcode audio and video', describe: 'Follow AAC and H.264 packet branches before the A/V muxer joins them.', run: () => transcode(true) },
  remux: { label: 'Stream copy and remux', describe: 'Follow the same AAC payload from MP4 to Matroska as the timestamp units change.', run: remux },
  live: { label: 'Capture live audio', describe: 'Accumulate device blocks, finish residual PCM and package the drained AAC packets.', run: liveCapture },
  audioOnly: { label: 'Extract audio only', describe: 'Select audio from A/V MP4 and write a stereo PCM WAVE file.', run: audioOnly },
  loudness: { label: 'Normalize program loudness', describe: 'Use supplied measurements to choose a fixed gain and apply it in a second pass.', run: loudness },
} as const

export type ProcessingPreset = keyof typeof processingPresets

export function processingTrace(preset: ProcessingPreset) {
  if (!Object.hasOwn(processingPresets, preset)) throw new RangeError('Unknown processing preset')
  return processingPresets[preset].run()
}
