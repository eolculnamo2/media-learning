export const audioMathSlug = 'audio-mathematics'

/** Small records used by the reference shell without loading the calculators. */
export const audioFormulaIndex = {
  'count-duration': { title: 'Sample frame count and duration', keywords: ['samples per channel', 'seconds to samples'] },
  'bytes-per-frame': { title: 'Bytes per sample frame', keywords: ['block alignment', 'block align', 'storage width'] },
  'pcm-storage': { title: 'PCM storage and bitrate', keywords: ['payload byte size', 'uncompressed data rate'] },
  'encoded-bitrate': { title: 'Average encoded bitrate', keywords: ['compressed payload', 'bits per second', 'VBR'] },
  'codec-cadence': { title: 'Codec frame duration and cadence', keywords: ['access units per second', 'packet duration', 'Opus', 'AAC'] },
  'sample-time': { title: 'Sample index and time', keywords: ['signed sample offset', 'seconds to index', 'read position'] },
  'time-base': { title: 'Time-base conversion', keywords: ['rescale', 'timestamp', 'ticks', '90 kHz', 'microseconds', 'rounding', 'AVRational'] },
  'channel-memory': { title: 'Channel memory and byte offsets', keywords: ['packed interleaved', 'contiguous planar', 'plane stride', 'address'] },
  'signal-level': { title: 'Peak, RMS, dB, and dBFS', keywords: ['amplitude', 'decibels', 'sample peak', 'level', 'gain'] },
  'dynamic-range': { title: 'Dynamic range', keywords: ['noise floor', 'usable amplitude ratio', 'decibels'] },
  'resampling-ratio': { title: 'Resampling ratio', keywords: ['output input rate', 'upsampling', 'downsampling', 'sample rate conversion'] },
  'ppm-drift': { title: 'Clock drift in ppm', keywords: ['parts per million', 'rate error', 'clock skew', 'excess frames'] },
  'cumulative-error': { title: 'Cumulative rounding error', keywords: ['quantization error', 'timestamp increment', 'boundary rounding'] },
  'segment-alignment': { title: 'Segment sample alignment', keywords: ['whole access units', 'AAC', '93.75', 'boundary error', 'target duration'] },
} as const

export type AudioFormulaId = keyof typeof audioFormulaIndex

export const audioFormulaIds = Object.keys(audioFormulaIndex) as AudioFormulaId[]

export const audioFormulaSearchRecords = audioFormulaIds.map((anchor) => ({
  kind: 'Formula' as const,
  chapterSlug: audioMathSlug,
  anchor,
  context: 'Audio Mathematics',
  ...audioFormulaIndex[anchor],
}))

/** The calculators live beside the models and source notes in their originating chapters. */
export const calculatorGroups = [
  {
    title: 'PCM, encoding and memory',
    entries: [
      { title: 'PCM counts and duration', chapterSlug: audioMathSlug, anchor: 'count-duration', formula: 'N = t × Fₛ', units: 'Sample frames, seconds, Hz', example: '1 s × 48,000 Hz = 48,000 frames, for any channel count.' },
      { title: 'PCM bitrate and storage', chapterSlug: audioMathSlug, anchor: 'pcm-storage', formula: 'Bytes = N × C × W / 8; bit/s = Fₛ × C × W', units: 'Storage bits per value, channels, bytes, bit/s', example: '1 s of 16-bit stereo at 48 kHz occupies 192,000 bytes at 1,536,000 bit/s.' },
      { title: 'Codec-frame and packet duration and count', chapterSlug: audioMathSlug, anchor: 'codec-cadence', formula: 'T = N_unit / Fₛ; count = interval × Fₛ / N_unit', units: 'Decoded frames per fixed unit, ms, units/s, whole units with rounding', example: 'A 960-frame packet at 48 kHz spans 20 ms. An aligned 2 s interval contains 100 such packets.' },
      { title: 'Average encoded bitrate', chapterSlug: audioMathSlug, anchor: 'encoded-bitrate', formula: 'bit/s = 8 × payload bytes / interval seconds', units: 'Bytes, seconds, bit/s', example: '32,000 payload bytes over 2 s average 128,000 bit/s.' },
      { title: 'Packed and planar byte offsets', chapterSlug: audioMathSlug, anchor: 'channel-memory', formula: 'Packed: b + (i × C + c) × S; contiguous planar: b + (c × N + i) × S', units: 'Zero-based frame and channel indices, storage bytes per value, byte offsets', example: 'In a tightly stored 48,000-frame stereo S16 buffer, frame 10 channel 1 starts at packed byte 42 or planar byte 96,020.' },
      { title: 'Memory layout with physical plane strides', chapterSlug: 'samples-frames-packets-and-buffers', anchor: 'pcm-memory', formula: 'Plane base + frame index × frame stride + within-frame channel offset', units: 'Plane base addresses, byte strides, storage bytes', example: 'A planar buffer uses the selected channel’s plane pointer and a zero within-frame channel offset.' },
      { title: 'PCM residency and memory traffic', chapterSlug: 'performance-and-systems-engineering', anchor: 'pcm-throughput', formula: 'Resident bytes = frames × frame bytes × streams; modeled traffic = 2 × stages × aggregate B/s', units: 'Complete frames, bytes, B/s per stream and in aggregate', example: 'One 48 kHz 16-channel Float32 stream carries 3,072,000 B/s of PCM.' },
    ],
  },
  {
    title: 'Timing, alignment and clocks',
    entries: [
      { title: 'Timestamp conversion and signed error', chapterSlug: audioMathSlug, anchor: 'time-base', formula: 'Destination ticks = source ticks × source base / destination base', units: 'Ticks; bases in s/tick; error in ticks or seconds', example: 'One 48 kHz sample period is 15/8 ticks at 90 kHz. Rounding to 2 adds 1/720,000 s.' },
      { title: 'Cumulative rounding error', chapterSlug: audioMathSlug, anchor: 'cumulative-error', formula: 'Repeated error = k × round(x) − k × x', units: 'Exact destination ticks per step, step count, signed ticks or seconds', example: 'Three 64/3 ms steps round individually to a total of 63 ms. The absolute endpoint is 64 ms.' },
      { title: 'Shared A/V boundaries', chapterSlug: 'av-synchronization-and-clock-domains', anchor: 'audio-video-boundaries', formula: 'For reduced Fₐ × Fᵥ_den / Fᵥ_num = p/q, the first shared positive boundary is p PCM frames and q video frames', units: 'Exact audio and video frame counts, seconds; common origin', example: '48 kHz audio and 60,000/1,001 fps video first share a PCM boundary at 4,004 audio frames and 5 video frames.', keywords: ['common grid', 'LCM', '59.94', 'fractional frame rate'] },
      { title: 'Whole-unit segment alignment', chapterSlug: audioMathSlug, anchor: 'segment-alignment', formula: 'Boundary k = round(k × target seconds × Fₛ / N_unit)', units: 'Whole coded units, sample frames, boundary error in ms', example: '2 s at 48 kHz is 93.75 AAC units of 1,024 frames. The first four near-target segment counts are 94, 94, 93 and 94.' },
      { title: 'Priming and final padding', chapterSlug: 'encoder-delay-priming-and-padding', anchor: 'priming-padding-simulator', formula: 'Decoded = ceil((lead + source) / unit) × unit; tail = decoded − lead − source', units: 'Decoded frames per channel, whole units and exact playback duration', example: 'At 48 kHz, 3,840 source frames plus 1,024 lead frames require five 1,024-frame units; 256 frames are discarded at the tail.', keywords: ['gapless', 'trim', 'encoder delay', 'pre-skip'] },
      { title: 'Clock drift and excess frame phase', chapterSlug: audioMathSlug, anchor: 'ppm-drift', formula: 'Clock lead = reference seconds × ppm / 1,000,000', units: 'Signed ppm, seconds, frame periods at the nominal rate', example: '+100 ppm leads by 6 ms or 288 frame periods after 60 s at 48 kHz.' },
      { title: 'Resampling ratio and nominal output count', chapterSlug: audioMathSlug, anchor: 'resampling-ratio', formula: 'Output/input = F_out / F_in; nominal output frames = N_in × F_out / F_in', units: 'Rates in Hz, sample-frame ratio and count', example: 'The ratio 160/147 maps a span of 441 frames at 44.1 kHz to 480 frames at 48 kHz.' },
      { title: 'Device queue occupancy and underruns', chapterSlug: 'audio-decoding-and-playback', anchor: 'device-ring-buffer', formula: 'Next occupancy = held + accepted − consumed; shortfall = requested − consumed', units: 'Complete PCM frames and callback positions; occupancy/Fₛ seconds of audio', example: 'At 48 kHz, 480 ready frames cover one 10 ms callback; requesting 480 with only 300 ready leaves 180 missing.', keywords: ['ring buffer', 'overrun', 'queue depth', 'backpressure'] },
      { title: 'End-to-end latency and throughput', chapterSlug: 'performance-and-systems-engineering', anchor: 'latency-budget', formula: 'Block latency = output event time − tagged input event time', units: 'Stage delays and waits in ms or µs; steady-state blocks/s', example: 'A 480-frame accumulation at 48 kHz adds 10 ms. Processing and decoding may overlap across different blocks.', keywords: ['latency calculator', 'jitter buffer', 'serial parallel', 'processing delay'] },
    ],
  },
  {
    title: 'Signal analysis and mixing',
    entries: [
      { title: 'FFT bin spacing', chapterSlug: 'digital-signal-processing', anchor: 'fft-lab', formula: 'Δf = Fₛ / NFFT', units: 'Hz and transform points', example: '48 kHz with a 1,024-point FFT yields 46.875 Hz bin spacing. Zero padding changes the grid spacing without narrowing the main lobe.', keywords: ['DFT', 'spectral bins', 'zero padding', 'frequency resolution'] },
      { title: 'RMS, dB and dBFS', chapterSlug: audioMathSlug, anchor: 'signal-level', formula: 'RMS = √(Σx²/N); dB = 20 log₁₀(A/A_ref)', units: 'Linear amplitude, dB, dBFS with full-scale reference', example: 'The complete cycle [0, 1, 0, −1] has peak 1 and RMS 1/√2, or about −3.0103 dBFS with peak reference 1.' },
      { title: 'Decibels to gain and headroom', chapterSlug: 'audio-quality-and-measurement', anchor: 'clipping-headroom', formula: 'Amplitude multiplier = 10^(dB/20)', units: 'dB, linear gain, normalized PCM amplitude', example: 'A −6 dB gain multiplies amplitude by about 0.5012. Multiplying by exactly 0.5 gives about −6.0206 dB.', keywords: ['dB to gain', 'gain conversion', 'amplitude multiplier', 'integer clipping'] },
      { title: 'Channel mixing matrix', chapterSlug: 'channels-and-spatial-audio', anchor: 'mixing-matrix', formula: 'yⱼ = Σᵢ Mⱼᵢ × xᵢ; peak bound = Σᵢ |Mⱼᵢ| for unit-bounded input channels', units: 'Dimensionless coefficients; one output row per channel', example: 'With coefficients 0.5 and 0.5, equal and opposite stereo channels cancel in the mono output.', keywords: ['rematrixing', 'downmix', 'stereo to mono', 'matrix calculator'] },
    ],
  },
] as const

export const specialistFormulaSearchRecords = calculatorGroups.flatMap(({ title: group, entries }) =>
  Array.from<typeof calculatorGroups[number]['entries'][number]>(entries)
    .filter(({ chapterSlug }) => chapterSlug !== audioMathSlug)
    .map(({ title, chapterSlug, anchor, ...fields }) => ({
      kind: 'Formula' as const,
      chapterSlug,
      anchor,
      title,
      context: group,
      keywords: 'keywords' in fields ? fields.keywords : undefined,
    })),
)
