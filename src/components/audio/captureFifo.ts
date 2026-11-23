import { audioUnitId } from './audioUnits.ts'
import type { AudioUnitId } from './audioUnits.ts'
import { sampleFrameCount } from './pcmModel.ts'

export type PartialFramePolicy = 'pad' | 'short' | 'drop'

export interface CaptureSpan {
  readonly block: AudioUnitId<'pcm-block'>
  readonly startFrame: bigint
  readonly blockOffset: bigint
  readonly frames: bigint
}

export interface EncoderSubmission {
  readonly index: bigint
  /** Capture timeline origin, in sample frames. Padding follows the last captured frame. */
  readonly startFrame: bigint
  readonly actualFrames: bigint
  readonly paddingFrames: bigint
  readonly sources: readonly CaptureSpan[]
}

export interface CaptureFifo {
  readonly encoderFrameSize: bigint
  readonly capturedFrames: bigint
  readonly pendingFrames: bigint
  readonly pending: readonly CaptureSpan[]
  readonly nextBlockIndex: bigint
  readonly nextSubmissionIndex: bigint
  readonly ended: boolean
}

export function createCaptureFifo(encoderFrameSize: bigint): CaptureFifo {
  if (sampleFrameCount(encoderFrameSize) === 0n) throw new RangeError('Encoder frame size must be positive')
  return {
    encoderFrameSize, capturedFrames: 0n, pendingFrames: 0n, pending: [],
    nextBlockIndex: 0n, nextSubmissionIndex: 0n, ended: false,
  }
}

function submission(index: bigint, actualFrames: bigint, paddingFrames: bigint, sources: readonly CaptureSpan[]): EncoderSubmission {
  return { index, startFrame: sources[0].startFrame, actualFrames, paddingFrames, sources }
}

/** Submit every full frame. Limit materialized submissions to 4096 per push. */
export function pushCaptureBlock(state: CaptureFifo, frames: bigint) {
  if (state.ended) throw new RangeError('Capture has ended')
  if (sampleFrameCount(frames) === 0n) throw new RangeError('Capture block must contain sample frames')

  const available = state.pendingFrames + frames
  const complete = available / state.encoderFrameSize
  if (complete > 4096n) throw new RangeError('A capture step can submit at most 4096 encoder frames')
  const capture: CaptureSpan = {
    block: audioUnitId('pcm-block', state.nextBlockIndex),
    startFrame: state.capturedFrames, blockOffset: 0n, frames,
  }
  const queued = [...state.pending, capture]
  const submissions: EncoderSubmission[] = []
  let head = 0
  for (let index = 0n; index < complete; index++) {
    let remaining = state.encoderFrameSize
    const sources: CaptureSpan[] = []
    while (remaining > 0n) {
      const span = queued[head]
      if (span.frames <= remaining) {
        sources.push(span)
        remaining -= span.frames
        head++
      } else {
        sources.push({ ...span, frames: remaining })
        queued[head] = {
          ...span, startFrame: span.startFrame + remaining, blockOffset: span.blockOffset + remaining, frames: span.frames - remaining,
        }
        remaining = 0n
      }
    }
    submissions.push(submission(state.nextSubmissionIndex + index, state.encoderFrameSize, 0n, sources))
  }
  const after: CaptureFifo = {
    ...state, capturedFrames: state.capturedFrames + frames, pendingFrames: available % state.encoderFrameSize,
    pending: queued.slice(head), nextBlockIndex: state.nextBlockIndex + 1n,
    nextSubmissionIndex: state.nextSubmissionIndex + complete,
  }
  return { after, capture, submissions }
}

/** Finish once. A short submission assumes the selected encoder accepts it. Drain follows all submissions. */
export function finishCaptureFifo(state: CaptureFifo, policy: PartialFramePolicy) {
  if (state.ended) throw new RangeError('Capture has ended')
  if (policy !== 'pad' && policy !== 'short' && policy !== 'drop') throw new RangeError('Unknown final partial-frame policy')
  const partial = state.pendingFrames
  const submissions: EncoderSubmission[] = []
  if (partial > 0n && policy !== 'drop') {
    submissions.push(submission(state.nextSubmissionIndex, partial, policy === 'pad' ? state.encoderFrameSize - partial : 0n, state.pending))
  }
  const after: CaptureFifo = {
    ...state, ended: true, pendingFrames: 0n, pending: [],
    nextSubmissionIndex: state.nextSubmissionIndex + BigInt(submissions.length),
  }
  return { after, submissions, discarded: policy === 'drop' ? state.pending : [], drainEncoder: true as const }
}

export const captureFifoExamples = {
  fixed: [256n, 256n, 256n, 256n, 256n],
  variable: [300n, 500n, 1400n, 100n],
} as const
