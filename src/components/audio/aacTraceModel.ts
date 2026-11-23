import { fixedUnitTrimTimeline } from './audioTrimModel.ts'

/** All intervals are half-open and measured in sample frames at one PCM rate. */
export function aacTrimTimeline(inputFrames: bigint, primingFrames: bigint, framesPerUnit: bigint) {
  const timeline = fixedUnitTrimTimeline(inputFrames, primingFrames, framesPerUnit)
  return {
    accessUnits: timeline.accessUnits,
    decodedFrames: timeline.decodedFrames,
    primingFrames,
    paddingFrames: timeline.endDiscard,
    presentationStart: timeline.intended.start,
    presentationEnd: timeline.intended.end,
  }
}
