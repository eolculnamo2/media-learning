import { rational } from '../../data/exactRational.ts'
import { parseAdtsHeader } from './adtsModel.ts'
import { playbackDeviceDefaults, simulatePlaybackDevice } from './audioPlaybackModel.ts'
import { independentClockError } from './audioSyncModel.ts'
import { fixedUnitTrimTimeline, trimDecodedFrames } from './audioTrimModel.ts'
import { channelPermutation } from './channelModel.ts'
import { inspectFragmentContinuity } from './mp4FragmentModel.ts'
import { inspectPcmWord, pcmWordFromBytes, pcmWordToBytes } from './pcmModel.ts'
import type { SampleFormat } from './pcmModel.ts'

export const faultCases = {
  healthy: ['Healthy', 'The sample counts, transport timestamps, channel identities and playback deadlines agree.'],
  clock: ['100 ppm clock error', 'Measure the slope against an independent clock. A clock offset fits one observation, while a rate correction addresses the growing error.'],
  missing: ['Missing AAC unit', 'The received unit count and ordinal sequence expose the loss. Recover the missing payload if possible, or conceal the interval and preserve its duration.'],
  tick: ['Off-by-one tick', 'One timestamp was advanced by one tick and the next start rejoined the original grid. Derive starts from cumulative counts and round those boundaries consistently.'],
  endian: ['Wrong endianness', 'The byte sequence is intact and its interpretation changed. Correct the reader contract or byte-swap once at the boundary.'],
  stereo: ['Stereo reversal', 'Slot count is unchanged while the channel marker order is reversed. Correct the role-to-slot permutation at the boundary that changed it.'],
  rate: ['Incorrect sample rate signaling', 'ADTS signals 44.1 kHz for material generated at 48 kHz. Restore metadata only if provenance proves the intended rate. Resample if the target requires actual 44.1 kHz PCM.'],
  tfdt: ['Erroneous tfdt', 'The second fragment starts one AAC unit past the previous decode end although all units arrived. Rebuild tfdt from the decode timeline, preserving any intentional discontinuity.'],
  producer: ['Slow producer', 'The producer misses its first deadline and subsequent callbacks exhaust the queue. Restore sustained throughput. A larger buffer absorbs transient stalls and adds latency.'],
  priming: ['Untrimmed priming', 'The full decoded count is correct and trailing padding is still removed. Restore the verified leading discard once.'],
} as const

export type AudioFault = keyof typeof faultCases

export function diagnoseAudio(fault: AudioFault) {
  const rate = 48000n
  const frameSize = 1024n
  const units = Array.from({ length: 8 }, (_, index) => ({
    ordinal: index + 1,
    start: BigInt(index) * frameSize + (fault === 'tick' && index === 1 ? 1n : 0n),
    end: BigInt(index) * frameSize + frameSize + (fault === 'tick' && index === 1 ? 1n : 0n),
  })).filter(({ ordinal }) => fault !== 'missing' || ordinal !== 2)
  const packetSteps = units.slice(1).map((unit, index) => unit.start - units[index].end)
  const secondBase = 4n * frameSize + (fault === 'tfdt' ? frameSize : 0n)
  const fragmentTiming = inspectFragmentContinuity([
    { sequence: 1, trackId: 1, start: 0n, end: 4n * frameSize },
    { sequence: 2, trackId: 1, start: secondBase, end: secondBase + 4n * frameSize },
  ])[1]
  const pcmFormat: SampleFormat = { kind: 'signed', storageBits: 16, validBits: 16 }
  const pcmBytes = pcmWordToBytes(0x1234n, pcmFormat, 'little')
  const word = pcmWordFromBytes(pcmBytes, pcmFormat, fault === 'endian' ? 'big' : 'little')
  const signaledHeader = parseAdtsHeader(Uint8Array.from([0xff, 0xf1, fault === 'rate' ? 0x50 : 0x4c, 0x80, 0x14, 0x5f, 0xfc]))
  const signaledRate = BigInt(signaledHeader.header!.rateHz)
  const [left, right] = channelPermutation(['L=+0.25', 'R=−0.50'], fault === 'stereo' ? ['R=−0.50', 'L=+0.25'] : ['L=+0.25', 'R=−0.50'])
  const playback = simulatePlaybackDevice({ ...playbackDeviceDefaults, producerPpm: fault === 'producer' ? -250000 : 0 })
  const clip = fixedUnitTrimTimeline(7000n, 1024n, frameSize)
  const trim = trimDecodedFrames(clip.decodedFrames, { start: fault === 'priming' ? 0n : clip.intended.start, end: clip.intended.end })
  const clockPpm = fault === 'clock' ? 100n : 0n
  return {
    units, packetSteps, fragmentTiming, pcmBytes, word, pcmCode: inspectPcmWord(word, pcmFormat).value,
    channelMarkers: [left === 0 ? 'L=+0.25' : 'R=−0.50', right === 1 ? 'R=−0.50' : 'L=+0.25'],
    signaledRate, interpretedHz: rational(997n * signaledRate, rate),
    clockShort: independentClockError(rational(10n), rational(0n), clockPpm, rate, '60000/1001').milliseconds,
    clockLong: independentClockError(rational(600n), rational(0n), clockPpm, rate, '60000/1001').milliseconds,
    playback, decodedFrames: clip.decodedFrames, trim,
  }
}
