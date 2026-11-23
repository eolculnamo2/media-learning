export type AudioRepresentation = 'physical' | 'pcm' | 'encoded' | 'packaged' | 'transport'

export const representationNames: Record<AudioRepresentation, string> = {
  physical: 'Pressure / voltage',
  pcm: 'PCM',
  encoded: 'Codec payload',
  packaged: 'Payload + container metadata',
  transport: 'Delivery',
}

const links = {
  boxes: { href: '/boxes', title: 'MP4 box tree' },
  samples: { href: '/samples', title: 'MP4 sample tables' },
  containers: { href: '/containers', title: 'Container formats' },
  fragments: { href: '/dash-fragments', title: 'DASH and fragmented MP4' },
  manifests: { href: '/manifests', title: 'DASH and HLS manifests' },
  mse: { href: '/browser-dash-mse', title: 'Browser DASH/MSE' },
  capabilities: { href: '/webcodecs#capabilities', title: 'WebCodecs capabilities' },
  browser: { href: '/webcodecs#api-pipelines', title: 'WebCodecs audio pipeline' },
  ffmpeg: { href: '/ffmpeg', title: 'FFmpeg reference' },
  codecs: { href: '/codecs', title: 'Codec reference' },
} as const

export const universeSources = {
  mic: { url: 'https://www.analog.com/en/resources/analog-dialogue/articles/understanding-microphone-sensitivity.html', title: 'Analog Devices · Microphone sensitivity (2013)' },
  adc: { url: 'https://www.analog.com/media/en/technical-documentation/data-sheets/ADAU1361.pdf', title: 'Analog Devices · ADAU1361 data sheet, Rev. E' },
  wave: { url: 'https://learn.microsoft.com/en-us/windows/win32/api/mmreg/ns-mmreg-waveformatex', title: 'Microsoft · WAVEFORMATEX' },
  channelMask: { url: 'https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ksmedia/ns-ksmedia-waveformatextensible', title: 'Microsoft · WAVEFORMATEXTENSIBLE' },
  aac: { url: 'https://github.com/FFmpeg/FFmpeg/blob/n8.0/libavcodec/aacenc.c', title: 'FFmpeg 8.0 · AAC encoder' },
  ffmpeg: { url: 'https://github.com/FFmpeg/FFmpeg/blob/n8.0/doc/ffmpeg.texi', title: 'FFmpeg 8.0 · Processing pipelines and stream copy' },
  isobmff: { url: 'https://www.w3.org/TR/2026/NOTE-mse-byte-stream-format-isobmff-20261109/', title: 'W3C · ISO BMFF Byte Stream Format (Group Note, 2026)' },
  opus: { url: 'https://www.rfc-editor.org/rfc/rfc7587.html#section-4', title: 'IETF · RFC 7587 §4 (2015)' },
  opusCodec: { url: 'https://www.rfc-editor.org/rfc/rfc6716.html#section-2', title: 'IETF · RFC 6716 §2 (2012)' },
  webcodecs: { url: 'https://www.w3.org/TR/2026/WD-webcodecs-20261119/', title: 'W3C · WebCodecs (Working Draft, November 2026)' },
  webAudio: { url: 'https://www.w3.org/TR/2021/REC-webaudio-20210617/', title: 'W3C · Web Audio 1.0 (Recommendation, 2021)' },
} as const

interface StageDefinition {
  title: string
  representation: AudioRepresentation
  responsibility: string
  algorithm: string
  failure: string
  related?: readonly (keyof typeof links)[]
  sources?: readonly (keyof typeof universeSources)[]
}

const stageDefinitions = {
  pressure: {
    title: 'Sound pressure', representation: 'physical',
    responsibility: 'The source and room determine the pressure that reaches the capsule.',
    algorithm: 'The model starts with a single 440 Hz sinusoid and traces the first channel.',
    failure: 'Confusing Pa, acoustic pressure, with dBFS, a level relative to a digital full scale.',
  },
  microphone: {
    title: 'Microphone', representation: 'physical',
    responsibility: 'The capsule transduces pressure into voltage. The analog front end sets ADC headroom.',
    algorithm: 'Multiply pressure by capsule sensitivity, then preamplify and low-pass filter before sampling.',
    failure: 'An overloaded capsule or preamp distorts before the PCM level meter can help.',
    sources: ['mic', 'adc'],
  },
  adc: {
    title: 'ADC → PCM', representation: 'pcm',
    responsibility: 'The ADC maps a band-limited voltage to clocked numeric values.',
    algorithm: 'Sample the input at n / sample rate, then round and saturate into the chosen signed integer range.',
    failure: 'Aliasing from energy above half the sample rate, or clipping at the ADC voltage rails.',
    sources: ['adc'],
  },
  process: {
    title: 'Process PCM', representation: 'pcm',
    responsibility: 'The PCM domain is where audio can be filtered, gained, mixed, or resampled.',
    algorithm: 'This path multiplies each sample by the preset gain. A production DSP stage can retain filter state across buffers.',
    failure: 'Quantization, clipping when returning to integer storage, or changing the rate label without resampling.',
    related: ['ffmpeg'], sources: ['ffmpeg'],
  },
  encode: {
    title: 'Encode', representation: 'encoded',
    responsibility: 'Collect the PCM span needed by the chosen codec configuration and produce an encoded payload.',
    algorithm: 'The trace groups one codec interval and estimates its payload bytes from the configured average bitrate.',
    failure: 'Reading the compressed bytes as sample values or expecting the encoder to emit a packet for every PCM write.',
    related: ['codecs', 'capabilities'], sources: ['aac', 'opus'],
  },
  mux: {
    title: 'Mux / package', representation: 'packaged',
    responsibility: 'The muxer writes the format’s metadata and places payload bytes alongside it.',
    algorithm: 'Associate units or PCM blocks with container bookkeeping. An A/V muxer uses timing to interleave separate tracks.',
    failure: 'Discarding codec configuration or assuming the container byte offsets still apply after repackaging.',
    related: ['boxes', 'samples', 'containers', 'fragments'],
  },
  transport: {
    title: 'Transport', representation: 'transport',
    responsibility: 'Delivery moves bytes to a receiver and has its own arrival timing.',
    algorithm: 'The file/segment model moves complete objects over HTTP. The RTP model sends timestamped packets with sequence numbers.',
    failure: 'Treating arrival time as media time or expecting a smaller payload alone to guarantee low latency.',
    related: ['manifests', 'mse'], sources: ['opus'],
  },
  demux: {
    title: 'Demux / unpack', representation: 'encoded',
    responsibility: 'Select an audio stream and recover the payload with configuration and timing.',
    algorithm: 'For MP4, resolve track metadata to byte ranges. For RTP, separate the payload and use sequence numbers to track loss or reordering.',
    failure: 'Submitting a whole container or RTP header to a decoder expecting codec payloads.',
    related: ['samples', 'browser'], sources: ['ffmpeg'],
  },
  decode: {
    title: 'Decode', representation: 'pcm',
    responsibility: 'The decoder recovers PCM from the coded stream and its configuration.',
    algorithm: 'Apply the codec inverse and track state across units. This trace follows represented time and uses a reference waveform for playback stages.',
    failure: 'Assuming the first decoded sample is the first intended sample. Priming, padding, and preroll can alter what is presented.',
    related: ['browser', 'ffmpeg'], sources: ['webcodecs'],
  },
  buffer: {
    title: 'Buffer PCM', representation: 'pcm',
    responsibility: 'Bridge the decoder or reader’s irregular production and the device’s periodic demand.',
    algorithm: 'Queue sample frames and convert occupancy to seconds using the playback sample rate.',
    failure: 'Measuring the depth of a PCM queue in packets or letting an underrun advance playback without a recovery policy.',
    related: ['browser'], sources: ['webAudio'],
  },
  output: {
    title: 'Output', representation: 'physical',
    responsibility: 'The output device clocks sample frames, converts to analog, and drives an amplifier and speaker.',
    algorithm: 'Rendering consumes frames in time order, a DAC and reconstruction filter produce a voltage, and the speaker moves air.',
    failure: 'Treating a decoded buffer or a render callback as proof a sample is already audible.',
    related: ['browser'], sources: ['adc', 'webAudio'],
  },
  sourceMp4: {
    title: 'Read source MP4', representation: 'packaged',
    responsibility: 'A file supplies the source representation of the tagged clip.',
    algorithm: 'The reader obtains container bytes including the audio track’s setup and sample tables.',
    failure: 'Starting at an arbitrary media offset before reading track configuration and timing.',
    related: ['boxes', 'samples'],
  },
  sourceDemux: {
    title: 'Demux source', representation: 'encoded',
    responsibility: 'The source demuxer identifies the audio track and reads its units.',
    algorithm: 'Parse track metadata and locate the source codec payload ranges and timestamps.',
    failure: 'Confusing the track timescale with a byte rate or losing timestamp context between source and destination.',
    related: ['samples', 'containers'], sources: ['ffmpeg'],
  },
  wavRead: {
    title: 'Read WAV PCM', representation: 'pcm',
    responsibility: 'The reader finds the PCM format and the data bytes in the RIFF/WAVE chunks.',
    algorithm: 'Read the format declaration, then advance by the declared block alignment to extract each sample frame.',
    failure: 'Assuming a fixed header length or using channel count alone to infer every speaker position.',
    related: ['containers'], sources: ['wave', 'channelMask'],
  },
} as const satisfies Record<string, StageDefinition>

export type UniverseStageId = keyof typeof stageDefinitions
type Packaging = 'WAVE' | 'MP4' | 'fMP4' | 'RTP'
type Codec = 'PCM' | 'AAC-LC' | 'Opus'

interface UniversePreset {
  id: string
  label: string
  description: string
  sampleRate: 48000 | 96000
  channels: readonly string[]
  storageBits: 16 | 24
  codec: Codec
  codecFrames?: number
  budgetBitsPerSecond?: number
  packaging: Packaging
  gain: number
  stages: readonly UniverseStageId[]
}

const stereo = ['L', 'R'] as const
const stereoPcm = { sampleRate: 48000, channels: stereo, storageBits: 16 } as const
const aacLc = { ...stereoPcm, codec: 'AAC-LC', codecFrames: 1024, budgetBitsPerSecond: 128000 } as const
const capture = ['pressure', 'microphone', 'adc', 'process'] as const
const playback = ['demux', 'decode', 'buffer', 'output'] as const
const captureAndDeliver = [...capture, 'encode', 'mux', 'transport', ...playback] as const
const sourceMp4 = ['sourceMp4', 'sourceDemux'] as const

export const universePresets: readonly UniversePreset[] = [
  {
    id: 'aac-mp4', label: 'AAC / MP4',
    description: 'Capture a stereo source, apply gain, encode AAC-LC, write MP4, and play the file after HTTP delivery.',
    ...aacLc, packaging: 'MP4', gain: 0.5, stages: captureAndDeliver,
  },
  {
    id: 'wav', label: 'WAV recording',
    description: 'Record PCM directly to RIFF/WAVE and open the local recording for playback. The audio bytes stay PCM inside the file.',
    ...stereoPcm, codec: 'PCM', packaging: 'WAVE', gain: 1,
    stages: [...capture, 'mux', 'wavRead', 'buffer', 'output'],
  },
  {
    id: 'live', label: 'Live A/V',
    description: 'Package live AAC with a separate video track in fMP4. Only audio counts appear in this trace. Each track’s time base must map to a common presentation timeline.',
    ...aacLc, packaging: 'fMP4', gain: 0.5, stages: captureAndDeliver,
  },
  {
    id: 'dash', label: 'DASH playback',
    description: 'Begin at HTTP delivery. The MPD identifies an audio representation and its segment addressing. Its initialization segment supplies track setup for the media segments.',
    ...aacLc, packaging: 'fMP4', gain: 1, stages: ['transport', ...playback],
  },
  {
    id: 'call', label: 'Low-latency communication',
    description: 'Send one 20 ms mono Opus packet per RTP packet in this preset. A receiver balances its jitter buffer against the target delay and treats late arrivals separately from missing media.',
    ...stereoPcm, channels: ['Mono'], codec: 'Opus', codecFrames: 960, budgetBitsPerSecond: 32000,
    packaging: 'RTP', gain: 0.5, stages: captureAndDeliver,
  },
  {
    id: 'transcode', label: 'Transcode AAC',
    description: 'Read a stereo AAC stream, decode it, reduce its PCM gain, and encode a new AAC stream before writing a new MP4.',
    ...aacLc, packaging: 'MP4', gain: 0.5, stages: [...sourceMp4, 'decode', 'process', 'encode', 'mux'],
  },
  {
    id: 'remux', label: 'Remux AAC',
    description: 'Move existing AAC payloads into fragmented MP4. Container timing and addressing can be rewritten. The modeled MP4-to-fMP4 mapping passes the codec payload through.',
    ...aacLc, packaging: 'fMP4', gain: 1, stages: [...sourceMp4, 'mux'],
  },
  {
    id: 'surround', label: '5.1 PCM',
    description: 'Record at 96 kHz with six packed 24-bit channel values per sample frame. This WAV example uses a WAVEFORMATEXTENSIBLE speaker mask; follow its declared channel order.',
    sampleRate: 96000, channels: ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'], storageBits: 24,
    codec: 'PCM', packaging: 'WAVE', gain: 1,
    stages: [...capture, 'mux', 'wavRead', 'buffer', 'output'],
  },
  {
    id: 'contribution', label: '16-channel PCM contribution',
    description: 'Carry sixteen ordered inputs to an ingest system. This WAVEFORMATEXTENSIBLE example uses a zero speaker mask and an agreed input order. The receiver recovers PCM and maps channels for its own use.',
    sampleRate: 48000, channels: Array.from({ length: 16 }, (_, index) => `Input ${index + 1}`), storageBits: 24,
    codec: 'PCM', packaging: 'WAVE', gain: 1,
    stages: [...capture, 'mux', 'transport', 'wavRead'],
  },
]

export const defaultUniversePreset = universePresets[0]
export const referenceTone = { hz: 440, peakPa: 0.2, millivoltsPerPa: 10, preampGain: 100, adcPeakVolts: 1 } as const

export function universeMetrics(preset: UniversePreset) {
  const sampleFrames = preset.codecFrames ?? preset.sampleRate / 50
  const bytesPerFrame = preset.channels.length * (preset.storageBits / 8)
  return {
    sampleFrames,
    channelValues: sampleFrames * preset.channels.length,
    durationMs: sampleFrames * 1000 / preset.sampleRate,
    bytesPerFrame,
    pcmBytes: sampleFrames * bytesPerFrame,
    pcmBitsPerSecond: preset.sampleRate * bytesPerFrame * 8,
    // A display estimate rounded to the nearest byte, never a coded payload size.
    budgetBytes: preset.budgetBitsPerSecond === undefined
      ? undefined
      : Math.round(preset.budgetBitsPerSecond * sampleFrames / (8 * preset.sampleRate)),
  }
}

export function tracePoint(seconds: number, bits: UniversePreset['storageBits'], gain: number) {
  const pressurePa = referenceTone.peakPa * Math.sin(2 * Math.PI * referenceTone.hz * seconds)
  const microphoneMv = pressurePa * referenceTone.millivoltsPerPa
  const adcVolts = microphoneMv * referenceTone.preampGain / 1000
  const magnitude = 2 ** (bits - 1)
  const code = Math.max(-magnitude, Math.min(magnitude - 1, Math.round(adcVolts / referenceTone.adcPeakVolts * magnitude)))
  return { pressurePa, microphoneMv, adcVolts, code, pcm: code / magnitude, processed: (code / magnitude) * gain }
}

export function inspectUniverseStage(preset: UniversePreset, id: UniverseStageId) {
  const base: StageDefinition = stageDefinitions[id]
  const count = universeMetrics(preset)
  const block = `${count.sampleFrames.toLocaleString()} sample frames · ${preset.sampleRate.toLocaleString()} frames/s · ${preset.channels.length} ch`
  const integerPcm = `Packed s${preset.storageBits} PCM · ${block} · ${count.pcmBytes.toLocaleString()} B`
  const floatPcm = `Normalized PCM values · ${block}`
  const payload = preset.codec === 'PCM' ? integerPcm
    : `${preset.codec === 'Opus' ? 'One Opus packet' : 'One AAC-LC access unit'} · ≈ ${count.budgetBytes} B modeled payload · ${count.sampleFrames.toLocaleString()} represented frames`
  const sourceUnit = preset.id === 'remux' ? `${payload} · stable payload identity A` : `${payload} · source unit A`
  const destinationUnit = preset.id === 'remux' ? sourceUnit : preset.id === 'transcode' ? `${payload} · new unit B` : payload
  const packaged = {
    WAVE: `RIFF/WAVE bytes · fmt metadata + ${count.pcmBytes.toLocaleString()} B of PCM for the tagged interval`,
    MP4: 'MP4 bytes · track configuration, sample tables, and payload',
    fMP4: 'fMP4 bytes · initialization metadata + timed fragments and payload',
    RTP: 'RTP packet · timestamp and sequence header + Opus payload',
  }[preset.packaging]
  const transport = preset.packaging === 'RTP'
    ? 'Received RTP packet · bytes, arrival time in ms, media timestamp in 48 kHz ticks'
    : 'HTTP object bytes · arrival time in ms (arrival clock)'
  const peakPress = `Pressure variation · ±${referenceTone.peakPa} Pa peak at ${referenceTone.hz} Hz`
  const peakMic = `Capsule voltage · ±${referenceTone.peakPa * referenceTone.millivoltsPerPa} mV peak before gain`
  const adcInput = 'Amplified, band-limited voltage · ±0.2 V peak in this model'
  const boundaries: Record<UniverseStageId, readonly [string, string]> = {
    pressure: ['Acoustic source motion', peakPress],
    microphone: [peakPress, `${peakMic}. ADC input after conditioning · ±0.2 V peak.`],
    adc: [adcInput, integerPcm],
    process: [preset.id === 'transcode' ? floatPcm : integerPcm, preset.codec === 'PCM' ? `${integerPcm} · unity gain` : `${floatPcm} · ×${preset.gain} gain`],
    encode: [floatPcm, destinationUnit],
    mux: [preset.codec === 'PCM' ? integerPcm : destinationUnit, packaged],
    transport: [packaged, transport],
    demux: [transport, payload],
    decode: [preset.id === 'transcode' ? sourceUnit : payload, floatPcm],
    buffer: [preset.codec === 'PCM' ? integerPcm : floatPcm, `Device-ready PCM · ${block} queued`],
    output: [`Device-ready PCM · ${block}`, 'Analog DAC voltage in V, then acoustic pressure in Pa'],
    sourceMp4: ['Stored MP4 file · bytes', 'MP4 audio track metadata and payload byte ranges'],
    sourceDemux: ['MP4 audio track metadata and payload byte ranges', sourceUnit],
    wavRead: [preset.id === 'contribution' ? transport : packaged, integerPcm],
  }
  const [input, output] = boundaries[id]
  let details = base
  if (id === 'mux' && preset.packaging === 'WAVE') {
    details = { ...base, title: 'Write WAV', algorithm: `Serialize interleaved signed little-endian PCM into data. The fmt chunk declares rate, storage width and block alignment, ${count.bytesPerFrame} bytes per sample frame here.`, sources: ['wave', 'channelMask'] }
  }
  if (id === 'mux' && preset.packaging === 'fMP4') {
    details = { ...base, algorithm: 'Place decoder configuration in the initialization segment, timing and sample metadata in moof, and payload in mdat.', sources: ['isobmff'] }
  }
  if (id === 'mux' && preset.packaging === 'RTP') {
    details = {
      ...base, title: 'Packetize RTP', representation: 'transport',
      responsibility: 'The packetizer adds the RTP sequence and timestamp fields.',
      algorithm: 'Place one Opus packet in each RTP payload. A 20 ms step advances the RTP timestamp by 960 ticks.',
      failure: 'Using arrival time for RTP timestamps or multiplying timestamp steps by channel count.',
      related: ['codecs'], sources: ['opus'],
    }
  }
  if (id === 'demux' && preset.packaging === 'RTP') {
    details = { ...base, title: 'Depacketize RTP', algorithm: 'Extract the Opus payload. Sequence and timestamp tracking support reordering, duplicate rejection and loss handling.', sources: ['opus'] }
  }
  if (id === 'encode') {
    details = {
      ...base,
      algorithm: preset.codec === 'AAC-LC'
        ? 'An AAC encoder can use a lapped transform, perceptual quantization and entropy coding. This path budgets one 1,024-frame interval.'
        : 'Opus can use linear prediction, a transform, or both, depending on its mode. This path budgets one 20 ms packet.',
      sources: preset.codec === 'AAC-LC' ? ['aac'] : ['opusCodec', 'opus'],
    }
  }
  return {
    ...details, input, output,
    related: (details.related ?? []).map((key) => links[key]),
    sources: (details.sources ?? []).map((key) => universeSources[key]),
  }
}
