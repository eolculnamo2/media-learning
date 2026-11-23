import {
  divideRational, formatDecimal, formatFraction, multiplyRational, parseRational, rational, rescaleTicks,
  secondsToTicks, ticksToSeconds, timeBase,
} from '../../data/exactRational.ts'
import type { Rational, RoundingPolicy } from '../../data/exactRational.ts'
import {
  averageEncodedBitrate, channelMemory, clockDrift, cumulativeRounding, durationToFrames, dynamicRangeDb,
  frameCadence, framesToSeconds, pcmLevels, pcmStorage, resampleRatio, sampleClock, segmentAlignment,
} from './audioMathModel.ts'
import type { AudioFormulaId } from './audioFormulaIndex.ts'
import type { StorageWidth } from './pcmModel.ts'

type Field = { id: string; label: string; initial: string; kind: 'integer' | 'rational' | 'samples' | 'width' | 'rounding' }
type Inputs = Readonly<Record<string, string>>
type Readout = readonly (readonly [label: string, value: string])[]
type Formula = {
  purpose: string
  equation: string
  assumptions: string
  example: string
  mistake: string
  related: readonly AudioFormulaId[]
  source?: { label: string; href: string }
  fields: readonly Field[]
  calculate: (input: Inputs) => Readout
}

const input = (id: string, label: string, initial: string, kind: Field['kind'] = 'integer'): Field => ({ id, label, initial, kind })
const frames = input('frames', 'Sample frames', '48000')
const rate = input('rate', 'Sample rate (Hz)', '48000')
const channels = input('channels', 'Channel count', '2')
const width = input('bits', 'Storage width (bits per channel value)', '16', 'width')
const duration = input('duration', 'Duration (s)', '1', 'rational')
const perUnit = input('perUnit', 'Sample frames per codec unit', '1024')
const rounding = input('rounding', 'Integer rounding', 'nearest-away', 'rounding')
const waveFormat = { label: 'Microsoft WAVEFORMATEX', href: 'https://learn.microsoft.com/en-us/windows/win32/api/mmeapi/ns-mmeapi-waveformatex' }
const decibels = { label: 'NIST SP 811 (2008), §8.7', href: 'https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-8' }
const ffmpeg = { label: 'FFmpeg 9.0 libavutil mathematics', href: 'https://ffmpeg.org/doxygen/9.0/group__lavu__math.html' }

function integer(text: string) {
  if (!/^[+-]?\d+$/.test(text.trim())) throw new RangeError('Enter a whole integer')
  return BigInt(text)
}

const smallInt = (text: string) => Number(integer(text))
const bits = (text: string) => smallInt(text) as StorageWidth
const policy = (values: Inputs) => values.rounding as RoundingPolicy
const seconds = (value: Rational) => exact(value, 's')
const ms = (seconds: Rational) => multiplyRational(seconds, rational(1000n))
const whole = (value: bigint | number) => value.toLocaleString('en-US')

function exact(value: Rational, unit: string) {
  if (value.denominator === 1n) return `${whole(value.numerator)} ${unit}`.trim()
  const decimal = formatDecimal(value)
  const operator = decimalIsExact(value, decimal) ? '=' : '≈'
  return `${formatFraction(value)} ${unit} (${operator} ${decimal} ${unit})`.replace(/  +/g, ' ').trim()
}

function decimalIsExact(value: Rational, decimal: string) {
  const display = parseRational(decimal.replace('−', '-'))
  return display.numerator === value.numerator && display.denominator === value.denominator
}

function ratio(text: string) {
  const result = parseRational(text)
  return Number(result.numerator) / Number(result.denominator)
}

const approximate = (value: number) => value === -Infinity ? '−∞' : value.toLocaleString('en-US', { maximumSignificantDigits: 9 })

export function readSegmentInputs(values: Inputs) {
  return {
    duration: parseRational(values.duration),
    boundary: integer(values.boundary),
    perUnit: integer(values.perUnit),
    rate: smallInt(values.rate),
    rounding: policy(values),
  }
}

export const audioFormulas: Record<AudioFormulaId, Formula> = {
  'count-duration': {
    purpose: 'Convert between elapsed time and the number of time positions in a PCM block.',
    equation: 't = N / Fₛ,   N = t × Fₛ',
    assumptions: 'N is the number of sample frames or samples per channel. Fₛ is the constant sample rate in Hz and t is duration in seconds. The interval may fall between whole frames.',
    example: '48,000 frames at 48,000 Hz occupy 1 s. At that rate 0.00001 s spans exactly 0.48 frame, so ceiling reserves one whole frame.',
    mistake: 'Multiplying by channel count when converting between time and sample frames.',
    related: ['sample-time', 'pcm-storage'],
    fields: [frames, rate, duration, rounding],
    calculate: (v) => {
      const sampleRate = smallInt(v.rate)
      const converted = durationToFrames(parseRational(v.duration), sampleRate, policy(v))
      return [['Duration from count', seconds(framesToSeconds(integer(v.frames), sampleRate))],
        ['Exact count from duration', exact(converted.exactTicks, 'sample frames')],
        ['Rounded count', `${whole(converted.ticks)} sample frames`],
        ['Duration error', seconds(converted.errorSeconds)]]
    },
  },
  'bytes-per-frame': {
    purpose: 'Find how many bytes one PCM time position consumes across all channels.',
    equation: 'B_frame = C × W / 8',
    assumptions: 'C counts channels and W is byte-aligned storage bits per channel value. The output is bytes per sample frame for tightly stored PCM.',
    example: 'Stereo with 16 storage bits uses 4 bytes per frame. Six channels in packed 24-bit storage use 18 bytes per frame.',
    mistake: 'Using valid bits in place of storage width. A 24-bit value in a 32-bit container occupies 4 bytes per channel.',
    related: ['pcm-storage', 'channel-memory'],
    source: { label: 'Microsoft WAVEFORMATEXTENSIBLE', href: 'https://learn.microsoft.com/en-us/windows/win32/api/mmreg/ns-mmreg-waveformatextensible' },
    fields: [channels, width],
    calculate: (v) => {
      const data = pcmStorage(1n, 1, smallInt(v.channels), bits(v.bits))
      return [['Channel value', `${whole(data.bytesPerSample)} bytes`], ['Sample frame', `${whole(data.bytesPerFrame)} bytes`]]
    },
  },
  'pcm-storage': {
    purpose: 'Size a PCM payload or budget its sustained data rate.',
    equation: 'B_payload = N × B_frame,   bitrate = 8 × Fₛ × B_frame',
    assumptions: 'N counts sample frames. B_frame is bytes per frame and Fₛ is frames/s. The result excludes headers, padding between planes or blocks, and allocator overhead.',
    example: '48,000 frames of 48 kHz, 16-bit stereo contain 96,000 channel values and 192,000 bytes. The PCM bitrate is 1,536,000 bit/s.',
    mistake: 'Confusing bytes/s with bits/s or converting bit/s to kbit/s with a divisor of 1,024.',
    related: ['bytes-per-frame', 'count-duration', 'encoded-bitrate'],
    source: waveFormat,
    fields: [frames, rate, channels, width],
    calculate: (v) => {
      const data = pcmStorage(integer(v.frames), smallInt(v.rate), smallInt(v.channels), bits(v.bits))
      return [['Sample frames', whole(data.sampleFrames)], ['Channel values', whole(data.scalarSamples)],
        ['Duration', seconds(rational(data.durationSeconds.numerator, data.durationSeconds.denominator))],
        ['PCM payload', `${whole(data.totalBytes)} bytes`], ['PCM bitrate', `${whole(data.bitsPerSecond)} bit/s`]]
    },
  },
  'encoded-bitrate': {
    purpose: 'Measure average coded payload bitrate over an observed interval.',
    equation: 'average bitrate = 8 × B_encoded / t',
    assumptions: 'B_encoded is total encoded payload bytes across the selected interval and t is the matching positive duration in seconds. Include container bytes only when deliberately measuring container-inclusive throughput.',
    example: '32,000 payload bytes over 2 s average 128,000 bit/s.',
    mistake: 'Taking an unweighted mean of packet bitrates when packet durations vary, or assuming a configured bitrate equals measured throughput.',
    related: ['pcm-storage', 'codec-cadence'],
    fields: [input('bytes', 'Encoded payload (bytes)', '32000'), { ...duration, initial: '2' }],
    calculate: (v) => [['Average payload bitrate', exact(averageEncodedBitrate(integer(v.bytes), parseRational(v.duration)), 'bit/s')]],
  },
  'codec-cadence': {
    purpose: 'Find the time and cadence of a fixed-size codec unit, then convert an aligned interval to whole units.',
    equation: 'T_unit = N_unit / Fₛ,   cadence = Fₛ / N_unit,   count = interval × cadence',
    assumptions: 'N_unit is decoded sample frames per unit and Fₛ is their rate in Hz. T_unit is seconds per unit and cadence is units/s. Use the actual coded configuration, including aggregation if a packet is the unit being counted. Count assumes the interval starts at a unit boundary. Rounding selects a whole-unit position and can move its endpoint.',
    example: 'An Opus packet representing 960 frames at 48 kHz spans 20 ms, or 50 such packets/s. A 1,024-frame unit at 48 kHz spans 64/3 ms at 46.875 units/s.',
    mistake: 'Equating one codec unit with one packet or one callback across all configurations.',
    related: ['count-duration', 'segment-alignment'],
    source: { label: 'RFC 7845 (2016), §4', href: 'https://www.rfc-editor.org/rfc/rfc7845.html#section-4' },
    fields: [perUnit, rate, { ...duration, initial: '2' }, rounding],
    calculate: (v) => {
      const data = frameCadence(integer(v.perUnit), smallInt(v.rate))
      const interval = parseRational(v.duration)
      if (interval.numerator < 0n) throw new RangeError('Duration cannot be negative')
      const result = secondsToTicks(interval, timeBase(data.seconds.numerator, data.seconds.denominator), policy(v))
      return [['Codec unit duration', exact(ms(data.seconds), 'ms')], ['Cadence', exact(data.unitsPerSecond, 'units/s')],
        ['Exact units in interval', exact(result.exactTicks, 'units')], ['Rounded count', `${whole(result.ticks)} units`],
        ['Endpoint error', seconds(result.errorSeconds)]]
    },
  },
  'sample-time': {
    purpose: 'Map sample positions to an instant and choose a frame position for an arbitrary instant.',
    equation: 't = i / Fₛ,   i = round(t × Fₛ)',
    assumptions: 'i is a signed frame position relative to the chosen origin. An actual buffer index is zero-based and nonnegative. t is time relative to the same origin in seconds and Fₛ is the rate in Hz.',
    example: 'At 48 kHz, index 48,000 is at +1 s. A time of −1/96,000 s is at −½ frame. Floor gives −1 and truncation gives 0.',
    mistake: 'Using an inclusive last index as the count. A 48,000-frame buffer starts at index 0 and ends at index 47,999.',
    related: ['count-duration', 'time-base'],
    fields: [input('index', 'Frame position', '48000'), rate, input('seconds', 'Time from origin (s)', '-1/96000', 'rational'), rounding],
    calculate: (v) => {
      const base = sampleClock(smallInt(v.rate))
      const converted = secondsToTicks(parseRational(v.seconds), base, policy(v))
      return [['Time from frame position', seconds(ticksToSeconds(integer(v.index), base))],
        ['Exact position from time', exact(converted.exactTicks, 'frames')],
        ['Rounded position', `${whole(converted.ticks)} frames`], ['Time error', seconds(converted.errorSeconds)]]
    },
  },
  'time-base': {
    purpose: 'Express the same media instant on a different integer tick grid.',
    equation: 'd_exact = s × (a_num / a_den) / (b_num / b_den),   d = round(d_exact)',
    assumptions: 's and d are signed source and destination ticks with a common origin. a and b are positive seconds per tick. The error is the rounded instant minus the exact instant.',
    example: '1 tick at 1/48,000 s per tick maps to 15/8 ticks at 1/90,000. Nearest gives 2 ticks, an error of +1/720,000 s.',
    mistake: 'Using ticks per second as the time base, converting through floating-point seconds, or treating format-specific missing-timestamp sentinels as ordinary offsets.',
    related: ['sample-time', 'cumulative-error'],
    source: ffmpeg,
    fields: [input('ticks', 'Source ticks', '1'), input('srcNum', 'Source base numerator', '1'),
      input('srcDen', 'Source base denominator', '48000'), input('dstNum', 'Destination base numerator', '1'),
      input('dstDen', 'Destination base denominator', '90000'), rounding],
    calculate: (v) => {
      const source = timeBase(integer(v.srcNum), integer(v.srcDen))
      const destination = timeBase(integer(v.dstNum), integer(v.dstDen))
      const ticks = integer(v.ticks)
      const result = rescaleTicks(ticks, source, destination, policy(v))
      return [['Source instant', seconds(ticksToSeconds(ticks, source))], ['Exact destination', exact(result.exactTicks, 'ticks')],
        ['Rounded destination', `${whole(result.ticks)} ticks`],
        ['Rounding error', exact(result.errorTicks, 'ticks')], ['Time error', seconds(result.errorSeconds)]]
    },
  },
  'channel-memory': {
    purpose: 'Find the first byte of a given channel value in packed and contiguous planar storage.',
    equation: 'packed = b + (i × C + c) × S,   planar = b + (c × N + i) × S',
    assumptions: 'b is the base byte offset, i the frame index, c the channel index, N the frame count, C the channel count, and S bytes per stored channel value. Indices start at zero. Each plane is N × S bytes.',
    example: 'In a stereo 16-bit buffer of 48,000 frames at base 0, frame 10 in channel 1 begins at byte 42 packed or byte 96,020 planar.',
    mistake: 'Using the contiguous-planar formula for separately allocated planes or strides with alignment padding.',
    related: ['bytes-per-frame', 'pcm-storage'],
    fields: [frames, channels, width, input('index', 'Frame index', '10'), input('channel', 'Channel index', '1'), input('base', 'Base offset (bytes)', '0')],
    calculate: (v) => {
      const data = channelMemory(integer(v.frames), smallInt(v.channels), bits(v.bits), integer(v.index), integer(v.channel), integer(v.base))
      return [['Packed start byte', whole(data.packed)], ['Planar start byte', whole(data.planar)],
        ['Bytes per plane', whole(data.planeBytes)], ['Total bytes', whole(data.totalBytes)]]
    },
  },
  'signal-level': {
    purpose: 'Measure the largest sample magnitude and the RMS level of a window, then express both relative to an amplitude reference.',
    equation: 'peak = max |xᵢ|,   RMS = √(Σxᵢ² / N),   L = 20 log₁₀(A / A_ref)',
    assumptions: 'xᵢ are normalized amplitudes in one channel over N samples. A is the peak or RMS amplitude and A_ref uses the same amplitude units. This calculator references normalized peak magnitude 1 for both dBFS readouts. Silence has level −∞.',
    example: 'The amplitudes 0, 1, 0, −1 have peak 1 and RMS 1/√2. The levels relative to peak full scale are 0 dBFS and about −3.0103 dBFS.',
    mistake: 'Using 10 log₁₀ for an amplitude ratio. That factor applies to power ratios. Sample peak can miss intersample peaks, and RMS is sensitive to the chosen window.',
    related: ['dynamic-range'],
    source: decibels,
    fields: [input('samples', 'Normalized samples (comma-separated)', '0, 1, 0, -1', 'samples'),
      input('reference', 'Amplitude reference for dB', '0.5', 'rational')],
    calculate: (v) => {
      const data = pcmLevels(v.samples.split(',').map(ratio), ratio(v.reference))
      return [['Peak amplitude', approximate(data.peak)], ['RMS amplitude', approximate(data.rms)],
        ['Peak level', `${approximate(data.peakDb)} dB`], ['RMS level', `${approximate(data.rmsDb)} dB`],
        ['Peak level (full scale)', `${approximate(data.peakDbfs)} dBFS`], ['RMS level (full scale)', `${approximate(data.rmsDbfs)} dBFS`]]
    },
  },
  'dynamic-range': {
    purpose: 'Express the ratio between the maximum usable signal and a specified minimum usable level.',
    equation: 'dynamic range = 20 log₁₀(A_max / A_min)',
    assumptions: 'A_max and A_min are positive amplitudes with the same units and measurement convention. The minimum may be an RMS noise floor under stated test conditions.',
    example: 'A maximum RMS amplitude of 1 and minimum of 0.0001 give an 80 dB range.',
    mistake: 'Using zero as the minimum, or predicting measured device dynamic range solely from PCM bit depth. A quantizer SNR estimate assumes a particular signal and noise model.',
    related: ['signal-level'],
    source: decibels,
    fields: [input('maximum', 'Maximum usable amplitude', '1', 'rational'), input('minimum', 'Minimum usable amplitude', '0.0001', 'rational')],
    calculate: (v) => [['Dynamic range', `${approximate(dynamicRangeDb(ratio(v.maximum), ratio(v.minimum)))} dB`]],
  },
  'resampling-ratio': {
    purpose: 'Find the exact ratio of output to input frame cadence and predict a nominal output count.',
    equation: 'R = F_out / F_in,   N_out = N_in × R',
    assumptions: 'Both rates are in Hz and counts are sample frames. The count is the ideal time span in output frames before endpoint rounding, filter delay, or flushing.',
    example: '44.1 kHz to 48 kHz gives 160/147 output frames per input frame. An input span of 441 frames corresponds to 480 output frames.',
    mistake: 'Using output/input as the increment of the input read position per output frame. That increment uses input/output.',
    related: ['count-duration', 'ppm-drift'],
    fields: [input('from', 'Input rate (Hz)', '44100'), input('to', 'Output rate (Hz)', '48000'), input('frames', 'Input sample frames', '441')],
    calculate: (v) => {
      const inRate = smallInt(v.from)
      const outRate = smallInt(v.to)
      const duration = framesToSeconds(integer(v.frames), inRate)
      const ratio = resampleRatio(inRate, outRate)
      return [['Output/input ratio', exact(ratio, 'output frames/input frame')],
        ['Input read step', exact(divideRational(rational(1n), ratio), 'input frames/output frame')],
        ['Nominal output count', exact(multiplyRational(duration, rational(BigInt(outRate))), 'sample frames')]]
    },
  },
  'ppm-drift': {
    purpose: 'Estimate how far a constant-rate clock moves ahead of or behind its nominal clock.',
    equation: 'ε = ppm / 10⁶,   Δt = t × ε,   ΔN = Fₛ × Δt',
    assumptions: 't is reference elapsed time in seconds, Fₛ is nominal frames/s, and ppm is signed rate error in parts per million. Clocks start together. ΔN is the excess frame phase, which may be fractional.',
    example: 'At 48 kHz, +100 ppm produces 288 extra frame periods over 60 s, equivalent to +6 ms at the nominal rate.',
    mistake: 'Confusing a clock running fast with a delayed timestamp, or attributing a fixed offset to a rate error.',
    related: ['resampling-ratio', 'cumulative-error'],
    fields: [rate, input('seconds', 'Reference elapsed time (s)', '60', 'rational'), input('ppm', 'Rate error (ppm)', '100', 'rational')],
    calculate: (v) => {
      const data = clockDrift(smallInt(v.rate), parseRational(v.seconds), parseRational(v.ppm))
      return [['Actual rate', exact(data.actualRate, 'Hz')], ['Excess frame phase', exact(data.excessFrames, 'frames')], ['Clock lead', exact(ms(data.errorSeconds), 'ms')]]
    },
  },
  'cumulative-error': {
    purpose: 'Compare accumulating rounded increments with rounding the exact elapsed time at each boundary.',
    equation: 'repeated error = k × round(x) − k × x,   boundary error = round(k × x) − k × x',
    assumptions: 'x is exact ticks per step on the destination grid and k counts equal steps from zero. Negative error is early. The step time is in seconds and the destination base is seconds per tick.',
    example: 'A 1,024-frame step at 48 kHz is 64/3 ms. Repeating 21 ms over 3 steps reaches 63 ms, 1 ms early. Rounding the total reaches 64 ms exactly.',
    mistake: 'Adding individually rounded frame durations then treating the sum as a measurement of clock drift.',
    related: ['time-base', 'segment-alignment', 'ppm-drift'],
    fields: [input('step', 'Step duration (s)', '8/375', 'rational'), input('steps', 'Step count', '3'),
      input('num', 'Destination base numerator', '1'), input('den', 'Destination base denominator', '1000'), rounding],
    calculate: (v) => {
      const data = cumulativeRounding(parseRational(v.step), integer(v.steps), timeBase(integer(v.num), integer(v.den)), policy(v))
      return [['Ideal step', exact(data.step.exactTicks, 'ticks')], ['Rounded step', `${whole(data.step.ticks)} ticks`],
        ['Exact elapsed span', exact(data.total.exactTicks, 'ticks')], ['Repeated increment', `${whole(data.repeatedTicks)} ticks`],
        ['Repeated error', exact(data.repeatedErrorTicks, 'ticks')], ['Repeated time error', seconds(data.repeatedErrorSeconds)],
        ['Rounded absolute boundary', `${whole(data.total.ticks)} ticks`], ['Boundary error', exact(data.total.errorTicks, 'ticks')],
        ['Boundary time error', seconds(data.total.errorSeconds)]]
    },
  },
  'segment-alignment': {
    purpose: 'Choose whole codec units at segment boundaries and measure the resulting timeline error.',
    equation: 'u = T_target × Fₛ / N_unit,   U_fixed(k) = k × round(u),   U_timeline(k) = round(k × u)',
    assumptions: 'T_target is segment seconds, Fₛ is frames/s, N_unit is decoded frames per unit, and k is a one-based boundary number. Segment length in units is the difference from its previous boundary. Both timelines share origin zero. A zero-unit result repeats a boundary. These strategies model alignment choices for fixed-duration units.',
    example: 'At 48 kHz with 1,024 frames per unit, 2 s is 93.75 units. Nearest boundary rounding yields segment counts 94, 94, 93, 94 and reaches the 8 s target exactly. Using 94 every time is 64/3 ms late at that boundary.',
    mistake: 'Placing a cut at a fractional codec unit or accumulating the same fractional duration error for every segment.',
    related: ['codec-cadence', 'cumulative-error', 'time-base'],
    fields: [{ ...duration, initial: '2' }, perUnit, rate, input('boundary', 'Boundary number', '4'), rounding],
    calculate: (v) => {
      const inputs = readSegmentInputs(v)
      const data = segmentAlignment(inputs.duration, inputs.boundary, inputs.perUnit, inputs.rate, inputs.rounding)
      return [['Ideal units per segment', exact(data.idealUnitsPerSegment, 'units')],
        ['Target boundary', seconds(data.idealBoundarySeconds)],
        ['Fixed count this segment', `${whole(data.fixedUnitsThisSegment)} units`],
        ['Fixed-count boundary', `${whole(data.fixedBoundaryFrames)} sample frames`],
        ['Fixed-count boundary error', exact(ms(data.fixedErrorSeconds), 'ms')],
        ['Timeline count this segment', `${whole(data.timelineUnitsThisSegment)} units`],
        ['Timeline boundary', `${whole(data.timelineBoundaryFrames)} sample frames`],
        ['Timeline boundary error', exact(ms(data.timelineErrorSeconds), 'ms')]]
    },
  },
}
