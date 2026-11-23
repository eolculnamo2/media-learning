export interface PcmFrameRange {
  readonly start: bigint
  readonly end: bigint
}

export interface DecodedClip {
  readonly decodedFrames: bigint
  readonly intended: PcmFrameRange
}

/** Zero-based, half-open frame coordinates at one PCM rate. */
export function trimDecodedFrames(decodedFrames: bigint, retained: PcmFrameRange) {
  const { start, end } = retained
  if (decodedFrames < 0n || start < 0n || end < start || end > decodedFrames) {
    throw new RangeError('Expected 0 ≤ trim start ≤ trim end ≤ decoded frame count')
  }
  return {
    retained: { start, end },
    presented: { start: 0n, end: end - start },
    frontDiscard: start,
    endDiscard: decodedFrames - end,
  }
}

/**
 * Round up to whole fixed-size coded units. The configured lead is counted
 * even for zero source frames. No extra unit is added at an exact boundary.
 */
export function fixedUnitTrimTimeline(inputFrames: bigint, primingFrames: bigint, framesPerUnit: bigint) {
  if (inputFrames < 0n || primingFrames < 0n || framesPerUnit < 1n) {
    throw new RangeError('Expected nonnegative PCM counts and a positive access-unit size')
  }
  const end = primingFrames + inputFrames
  const accessUnits = (end + framesPerUnit - 1n) / framesPerUnit
  const decodedFrames = accessUnits * framesPerUnit
  const trim = trimDecodedFrames(decodedFrames, { start: primingFrames, end })
  return { accessUnits, decodedFrames, intended: trim.retained, ...trim }
}

export const clipTrimPolicies = {
  none: 'No trim',
  front: 'Front trim only',
  end: 'End trim only',
  full: 'Full timeline metadata',
} as const

export type ClipTrimPolicy = keyof typeof clipTrimPolicies

/**
 * Lay out independently decoded clips consecutively at one shared PCM rate.
 * The gap at each join is retained non-program PCM, with no assumption about
 * its amplitude. This models sample placement, independent of codec state.
 */
export function concatenateTrimmedClips(clips: readonly DecodedClip[], policy: ClipTrimPolicy) {
  if (!Object.hasOwn(clipTrimPolicies, policy)) throw new RangeError('Unknown trim policy')
  let cursor = 0n
  let intendedFrames = 0n
  let previousProgramEnd = 0n
  const joins: PcmFrameRange[] = []
  const placements = clips.map(({ decodedFrames, intended }, index) => {
    const truth = trimDecodedFrames(decodedFrames, intended)
    const retained = {
      start: policy === 'front' || policy === 'full' ? truth.retained.start : 0n,
      end: policy === 'end' || policy === 'full' ? truth.retained.end : decodedFrames,
    }
    const output = { start: cursor, end: cursor + retained.end - retained.start }
    const program = {
      start: cursor + truth.retained.start - retained.start,
      end: cursor + truth.retained.end - retained.start,
    }
    if (index > 0) joins.push({ start: previousProgramEnd, end: program.start })
    cursor = output.end
    previousProgramEnd = program.end
    intendedFrames += truth.presented.end
    return { retained, output, program }
  })
  return { placements, joins, presentedFrames: cursor, intendedFrames, extraFrames: cursor - intendedFrames }
}
