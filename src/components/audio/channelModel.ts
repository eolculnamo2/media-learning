import { channelCount } from './pcmModel.ts'

/** WAVEFORMATEXTENSIBLE speaker positions, ordered by increasing mask bit. */
export const waveSpeakerOrder = [
  'FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'FLC', 'FRC', 'BC',
  'SL', 'SR', 'TC', 'TFL', 'TFC', 'TFR', 'TBL', 'TBC', 'TBR',
] as const

export type SpeakerRole = typeof waveSpeakerOrder[number]

export function waveChannelMask(roles: readonly SpeakerRole[]): number {
  channelCount(roles.length)
  return roles.reduce((mask, role) => {
    const bit = waveSpeakerOrder.indexOf(role)
    if (bit < 0) throw new RangeError('Unknown WAVE speaker position')
    const flag = 2 ** bit
    if (mask & flag) throw new RangeError('A WAVE speaker mask cannot repeat a position')
    return mask | flag
  }, 0)
}

/** Zero is unspecified. This helper covers the 18 named WAVE positions. */
export function waveRolesFromMask(mask: number): SpeakerRole[] {
  if (!Number.isInteger(mask) || mask < 0 || mask >= 2 ** waveSpeakerOrder.length) {
    throw new RangeError('Expected a WAVE mask using the 18 named speaker positions')
  }
  return waveSpeakerOrder.filter((_, index) => mask & 2 ** index)
}

export const speakerLayouts = {
  waveStereo: { label: 'Stereo · WAVE', order: ['FL', 'FR'], convention: 'WAVEFORMATEXTENSIBLE' },
  waveBack51: { label: '5.1 back · WAVE', order: ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'], convention: 'WAVEFORMATEXTENSIBLE' },
  waveSide51: { label: '5.1 side · WAVE', order: ['FL', 'FR', 'FC', 'LFE', 'SL', 'SR'], convention: 'WAVEFORMATEXTENSIBLE' },
  opus51: { label: '5.1 · Ogg Opus', order: ['FL', 'FC', 'FR', 'BL', 'BR', 'LFE'], convention: 'Ogg Opus family 1' },
  wave71: { label: '7.1 · WAVE', order: ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'], convention: 'WAVEFORMATEXTENSIBLE' },
  opus71: { label: '7.1 · Ogg Opus', order: ['FL', 'FC', 'FR', 'SL', 'SR', 'BL', 'BR', 'LFE'], convention: 'Ogg Opus family 1' },
} as const satisfies Record<string, { label: string; order: readonly SpeakerRole[]; convention: string }>

export interface ChannelRoute<Channel extends string = string> {
  readonly source: Channel
  readonly destination: Channel
}

/** Physical reordering uses destination order to select a source slot for each output slot. */
export function channelPermutation<Channel extends string>(source: readonly Channel[], destination: readonly Channel[]): number[] {
  channelCount(source.length)
  if (source.length !== destination.length || new Set(source).size !== source.length || new Set(destination).size !== destination.length) {
    throw new RangeError('Channel orders must contain the same distinct identities')
  }
  return destination.map((channel) => {
    const slot = source.indexOf(channel)
    if (slot < 0) throw new RangeError('Channel orders must contain the same distinct identities')
    return slot
  })
}

/** Reassign one source to a destination, exchanging the previous assignments. */
export function assignChannel<Channel extends string>(
  routes: readonly ChannelRoute<Channel>[], source: Channel, destination: Channel,
): ChannelRoute<Channel>[] {
  channelPermutation(routes.map((route) => route.source), routes.map((route) => route.destination))
  const current = routes.find((route) => route.source === source)
  const other = routes.find((route) => route.destination === destination)
  if (!current || !other) throw new RangeError('Unknown channel assignment')
  return routes.map((route) => {
    if (route === current) return { source, destination }
    if (route === other) return { ...route, destination: current.destination }
    return route
  })
}

export function routeIsAudible<Channel extends string>(source: Channel, muted: readonly Channel[], solo: Channel | null): boolean {
  return !muted.includes(source) && (solo === null || solo === source)
}

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`)
  return value
}

function normalized(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 1) throw new RangeError('Input samples must be within ±1')
  return value
}

function gainToHeadroomDb(magnitude: number): number {
  return magnitude === 0 ? Infinity : -20 * Math.log10(magnitude)
}

/**
 * One PCM sample frame. Matrix rows address outputs and columns address inputs.
 * Apply a nonnegative linear gain after summing. Return float samples and a
 * separate simulation of a ±1 hard-clipped boundary. Each input lies in ±1.
 */
export function mixChannelFrame(input: readonly number[], matrix: readonly (readonly number[])[], gain = 1) {
  channelCount(input.length)
  channelCount(matrix.length)
  for (const sample of input) normalized(sample)
  if (finite(gain, 'Gain') < 0) throw new RangeError('Gain must be nonnegative')

  return matrix.map((row) => {
    if (row.length !== input.length) throw new RangeError('Each matrix row must contain one coefficient per input')
    const products = row.map((coefficient, index) => finite(coefficient, 'Coefficient') * input[index])
    const sum = finite(products.reduce((total, product) => total + product, 0), 'Sum')
    const raw = finite(gain * sum, 'Output')
    const peakBound = finite(gain * row.reduce((total, coefficient) => total + Math.abs(coefficient), 0), 'Peak bound')
    return {
      products, sum, raw, limited: Math.max(-1, Math.min(1, raw)), clips: Math.abs(raw) > 1,
      headroomDb: gainToHeadroomDb(Math.abs(raw)), peakBound, worstCaseHeadroomDb: gainToHeadroomDb(peakBound),
    }
  })
}

export const matrixPresets = {
  stereoMono: {
    label: 'Stereo → mono', inputs: ['FL', 'FR'], outputs: ['M'],
    matrix: [[0.5, 0.5]],
  },
  surround51: {
    label: '5.1 → stereo', inputs: ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'], outputs: ['FL', 'FR'],
    matrix: [[1, 0, Math.SQRT1_2, 0, Math.SQRT1_2, 0], [0, 1, Math.SQRT1_2, 0, 0, Math.SQRT1_2]],
  },
  surround71: {
    label: '7.1 → stereo', inputs: ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'], outputs: ['FL', 'FR'],
    matrix: [[1, 0, Math.SQRT1_2, 0, 0.5, 0, 0.5, 0], [0, 1, Math.SQRT1_2, 0, 0, 0.5, 0, 0.5]],
  },
} as const

export function midSide(left: number, right: number) {
  return { mid: (normalized(left) + normalized(right)) / 2, side: (left - right) / 2 }
}
