import { audioCodecSlug } from './audioCodecIndex.ts'
import { audioMathSlug } from './audioFormulaIndex.ts'
import { audioGlossarySlug } from './audioGlossaryIndex.ts'

export interface AudioSectionMetadata {
  id: string
  title: string
  keywords?: readonly string[]
}

export interface AudioChapterMetadata {
  slug: string
  title: string
  summary: string
  keywords?: readonly string[]
  sections: readonly AudioSectionMetadata[]
}

export interface AudioSearchRecord {
  kind: 'Chapter' | 'Section' | 'Glossary' | 'Formula' | 'Codec'
  title: string
  chapterSlug: string
  anchor?: string
  context?: string
  keywords?: readonly string[]
}

export const audioChapters = [
  {
    slug: 'the-audio-universe',
    title: 'The Audio Universe',
    summary: 'Follow one sound from pressure to sample frames, encoded payloads, and back to pressure.',
    keywords: ['microphone', 'speaker', 'signal chain', 'media pipeline'],
    sections: [
      { id: 'signal-chain', title: 'Where does the representation change?', keywords: ['transducer', 'ADC', 'DAC', 'sample rate', 'PCM', 'bitstream'] },
      { id: 'pipeline', title: 'Microphone-to-speaker pipeline', keywords: ['gain', 'DSP', 'AAC', 'Opus', 'MP4', 'WAV', 'DASH', 'RTP', 'muxer', 'decoder', 'multichannel'] },
      { id: 'worked-example', title: 'Track duration, payload, and overhead', keywords: ['bitrate', 'sample frames', 'access unit', 'bytes', 'sample clock', 'timestamp'] },
      { id: 'practice', title: 'Predict what survives a remux', keywords: ['stream copy', 'transcoding', 'container', 'clip', 'layout', 'failure modes'] },
    ],
  },
  {
    slug: 'digital-audio-and-pcm',
    title: 'Digital Audio and PCM',
    summary: 'Follow a continuous signal through sampling and quantization, then inspect the PCM values and bytes it produces.',
    keywords: ['digital audio', 'pulse code modulation', 'sample rate', 'bit depth'],
    sections: [
      { id: 'sample-frames', title: 'What determines time and storage?', keywords: ['sample frames', 'samples per channel', 'duration', 'PCM bitrate', 'byte size'] },
      { id: 'adc-simulator', title: 'ADC simulator and aliasing', keywords: ['sampling', 'Nyquist', 'anti-alias', 'reconstruction', 'sinc', 'DAC'] },
      { id: 'quantization', title: 'Quantization, clipping, and noise', keywords: ['dynamic range', 'SNR', 'dither', 'noise shaping', 'saturation'] },
      { id: 'pcm-inspector', title: 'PCM word and byte-order inspector', keywords: ['endianness', 'signed', 'unsigned', 'floating point', 'packed 24-bit', 'valid bits', 'hex', 'binary'] },
      { id: 'practice', title: 'Predict the byte order and duration', keywords: ['24 in 32', 'little endian', 'storage width', 'exercise'] },
    ],
  },
  {
    slug: 'physics-of-sound',
    title: 'Physics of Sound',
    summary: 'Measure a modeled pressure wave, add tones with different phases, and build wave shapes one harmonic at a time.',
    keywords: ['acoustics', 'sound waves', 'synthesis'],
    sections: [
      { id: 'waveform', title: 'Pressure, period, and wavelength', keywords: ['amplitude', 'frequency', 'zero crossings', 'phase', 'sine'] },
      { id: 'superposition', title: 'Superposition and phase cancellation', keywords: ['interference', 'constructive', 'destructive', 'mix', 'delay'] },
      { id: 'harmonics', title: 'Fundamentals, harmonics, and timbre', keywords: ['square', 'triangle', 'sawtooth', 'additive synthesis', 'spectrum'] },
      { id: 'levels-and-hearing', title: 'Pressure level and hearing sensitivity', keywords: ['equal loudness', 'SPL', 'decibel', 'RMS', 'dBFS'] },
      { id: 'practice', title: 'Predict the effect of a path delay', keywords: ['exercise', 'phase shift', 'acoustic path'] },
    ],
  },
  {
    slug: audioMathSlug,
    title: 'Audio Mathematics',
    summary: 'Calculate audio counts, storage, levels, and timing with explicit units and rounding.',
    keywords: ['audio formulas', 'exact arithmetic', 'calculators', 'rational'],
    sections: [
      { id: 'exact-units', title: 'Choose units before rounding', keywords: ['exact fractions', 'bigint', 'timestamps'] },
      { id: 'worked-example', title: 'One second of stereo PCM', keywords: ['48 kHz', '16-bit stereo'] },
      { id: 'formulas', title: 'Formula reference and calculators' },
      { id: 'practice', title: 'Predict the sign and accumulation of error', keywords: ['exercise', 'audio timing'] },
    ],
  },
  {
    slug: 'samples-frames-packets-and-buffers',
    title: 'Samples, Frames, Packets and Buffers',
    summary: 'Trace audio units across API boundaries, find PCM byte offsets, and carry sample frames between capture and an encoder.',
    keywords: ['audio units', 'sample frame', 'packetization', 'audio buffer', 'PCM'],
    sections: [
      { id: 'unit-hierarchy', title: 'Which boundary does each API count?', keywords: ['channel value', 'sample frame', 'codec frame', 'access unit', 'packet', 'container sample', 'chunk', 'segment', 'device buffer', 'AAC', 'Opus', 'RTP'] },
      { id: 'api-boundaries', title: 'FFmpeg and WebCodecs objects', keywords: ['AVFrame', 'AVPacket', 'AudioData', 'EncodedAudioChunk', 'timestamp', 'time base'] },
      { id: 'pcm-memory', title: 'Locate one channel value in PCM memory', keywords: ['packed', 'planar', 'interleaved', 'strides', 'plane pointers', 'alignment', 'padding', 'ownership', 'byte offset', 'surround'] },
      { id: 'capture-fifo', title: 'Carry capture blocks across encoder boundaries', keywords: ['capture FIFO', 'queue', 'encoder', 'block', 'carry', 'partial frame', 'end of stream', 'tail trim'] },
      { id: 'practice', title: 'Predict the residual carry and final duration', keywords: ['exercise', 'carry', 'padding', 'duration'] },
    ],
  },
  {
    slug: 'channels-and-spatial-audio',
    title: 'Channels and Spatial Audio',
    summary: 'Trace channel identities from PCM memory to speakers, edit a downmix, and find where a playback path changes the layout.',
    keywords: ['channel layout', 'surround sound', 'spatial audio'],
    sections: [
      { id: 'channel-layouts', title: 'What does each channel carry?', keywords: ['stereo', 'dual mono', 'channel mask', 'WAVEFORMATEXTENSIBLE', 'Opus mapping family', 'coupled stream'] },
      { id: 'speaker-memory', title: 'Trace a PCM slot to a speaker', keywords: ['packed', 'planar', 'reorder', 'interleaved', 'channel assignment', 'mute', 'solo', '5.1', '7.1'] },
      { id: 'mixing-matrix', title: 'Mix channels and budget headroom', keywords: ['mixing matrix', 'stereo to mono', 'downmix', 'clipping', 'LFE', 'bass management', 'mid-side', 'correlation', 'coupling'] },
      { id: 'spatial-formats', title: 'Speaker beds, objects, sound fields, and ears', keywords: ['object-based audio', 'ambisonics', 'binaural', 'headphones', 'ACN', 'SN3D', 'HRTF'] },
      { id: 'compatibility', title: 'Locate where surround is lost', keywords: ['compatibility', 'codec profile', 'browser', 'OS', 'endpoint', 'device', 'renderer'] },
      { id: 'practice', title: 'Predict what survives stereo playback', keywords: ['exercise', 'downmix', 'LFE', 'reorder'] },
    ],
  },
  {
    slug: 'digital-signal-processing',
    title: 'Digital Signal Processing',
    summary: 'Trace what filters and dynamics processors do to PCM samples, spectra, and transients.',
    keywords: ['signal processing', 'DSP', 'audio processing'],
    sections: [
      { id: 'signal-processing', title: 'Which part of the signal needs to change?', keywords: ['gain', 'mixing', 'normalization', 'headroom', 'true peak', 'loudness'] },
      { id: 'convolution', title: 'Convolve a signal with its impulse response', keywords: ['linear time invariant', 'LTI', 'linear convolution', 'impulse response', 'FIR taps'] },
      { id: 'filter-lab', title: 'Compare filter response, waveforms, and spectra', keywords: ['FIR', 'IIR', 'biquad', 'low-pass', 'high-pass', 'band-pass', 'EQ', 'phase', 'group delay'] },
      { id: 'windows-and-leakage', title: 'Read a spectrum from a finite record', keywords: ['DFT', 'bin spacing', 'window', 'Hann', 'spectral leakage'] },
      { id: 'fft-lab', title: 'Measure frequency, magnitude, and phase with an FFT', keywords: ['fast Fourier transform', 'frequency transforms', 'complex coefficients', 'zero padding', 'resolving power', 'Blackman'] },
      { id: 'spectrogram', title: 'Follow tones and transients in a spectrogram', keywords: ['STFT', 'short-time Fourier transform', 'time-frequency resolution', 'sweep', 'hop size'] },
      { id: 'mdct', title: 'Reconstruct overlapping blocks with an MDCT', keywords: ['DCT', 'discrete cosine transform', 'modified discrete cosine transform', 'TDAC', 'time-domain aliasing cancellation', 'overlap-add'] },
      { id: 'dynamics', title: 'Shape dynamics while preserving transients', keywords: ['compressor', 'limiter', 'noise gate', 'threshold', 'ratio', 'knee', 'attack', 'release', 'makeup gain'] },
      { id: 'practice', title: 'Predict steady gain and a transient’s peak', keywords: ['exercise', 'time constant', 'compressor gain'] },
    ],
  },
  {
    slug: 'audio-compression-fundamentals',
    title: 'Audio Compression Fundamentals',
    summary: 'Trace how a codec budgets bits, represents prediction errors, and reconstructs PCM from quantized coefficients.',
    keywords: ['lossless', 'lossy', 'audio codec', 'audio compression', 'rate distortion'],
    sections: [
      { id: 'redundancy', title: 'Which information can the decoder recover?', keywords: ['statistical redundancy', 'perceptual redundancy', 'prediction', 'residual', 'entropy', 'quantization', 'transform'] },
      { id: 'entropy-coding', title: 'Represent prediction errors and quantized values', keywords: ['entropy coding', 'Huffman', 'Rice', 'range coding', 'FLAC'] },
      { id: 'masking-lab', title: 'Allocate a limited bit budget across bands', keywords: ['masking', 'psychoacoustic', 'critical bands', 'bit allocation', 'reconstruction error'] },
      { id: 'block-trace', title: 'Follow an encoded block through reconstruction', keywords: ['MDCT', 'windowing', 'Rice coding', 'overlap-add', 'encoder', 'decoder'] },
      { id: 'stereo-and-transients', title: 'Use relationships across channels and time', keywords: ['joint stereo', 'mid side', 'spectral band replication', 'SBR', 'parametric stereo', 'PS', 'pre-echo', 'transients'] },
      { id: 'rate-control', title: 'Choose where bitrate, CPU time, and delay can vary', keywords: ['CBR', 'ABR', 'constrained VBR', 'bit reservoir', 'encoder complexity', 'lookahead'] },
      { id: 'practice', title: 'Predict where a fixed bit budget goes', keywords: ['exercise', 'masking', 'RMS error'] },
    ],
  },
  {
    slug: audioCodecSlug,
    title: 'Audio Codec Encyclopedia',
    summary: 'Compare codec profiles, frame timing, transport and decoder requirements for a specific audio workflow.',
    keywords: ['codecs', 'audio formats', 'licensing', 'compression'],
    sections: [
      { id: 'codec-selection', title: 'Which constraints narrow the choice?', keywords: ['access unit', 'codec delay', 'packet overhead'] },
      { id: 'codec-directory', title: 'Find codecs by workflow', keywords: ['browser streaming', 'live broadcast', 'archival', 'contribution', 'low latency'] },
      { id: 'codec-compare', title: 'Compare codec records', keywords: ['comparisons', 'bitrate', 'transport', 'preroll'] },
      { id: 'codec-reference', title: 'Inspect a codec record' },
      { id: 'practice', title: 'Predict the payload and packet rates', keywords: ['exercise', 'RTP', 'silence suppression'] },
    ],
  },
  {
    slug: 'aac-deep-dive',
    title: 'AAC Deep Dive',
    summary: 'Inspect AAC configuration and framing, and trace access-unit timing through decoder overlap and presentation trim.',
    keywords: ['AAC', 'AAC-LC', 'HE-AAC', 'MPEG-4 Audio', 'extradata'],
    sections: [
      { id: 'profiles', title: 'Derive duration from the AAC configuration', keywords: ['Audio Object Type', '960 samples', 'SBR', 'PS', 'AAC-LD', 'AAC-ELD'] },
      { id: 'coded-tools', title: 'Read the structure inside an AAC access unit', keywords: ['Huffman', 'TNS', 'scale factors', 'SCE', 'CPE', 'LFE', 'PCE'] },
      { id: 'audio-specific-config', title: 'Inspect AudioSpecificConfig', keywords: ['ASC', 'frameLengthFlag', 'explicit sampling frequency', 'decoder config'] },
      { id: 'adts-header', title: 'Inspect an ADTS header', keywords: ['syncword', 'ADTS CRC', 'raw data block', 'buffer fullness'] },
      { id: 'framing', title: 'Locate frame boundaries and clocks across transports', keywords: ['AAC multiplexing', 'LATM', 'LOAS', 'MPEG-TS', 'fMP4'] },
      { id: 'overlap-and-trim', title: 'Follow overlap, decoded output, and presentation trim', keywords: ['AAC priming', 'overlap-add', 'encoder delay', 'gapless', 'padding'] },
      { id: 'local-adts', title: 'Inspect an ADTS file locally', keywords: ['local file', 'ADTS scan', 'frame offsets'] },
      { id: 'practice', title: 'Predict what a stream copy preserves', keywords: ['remux', 'AAC duration', 'exercise'] },
    ],
  },
  {
    slug: 'opus-deep-dive',
    title: 'Opus Deep Dive',
    summary: 'Read Opus packet duration, reconstruct packets from Ogg pages, and work out what the decoder plays after trim, seeking and loss.',
    keywords: ['Opus', 'Ogg', 'SILK', 'CELT', 'RTP', 'Matroska', 'dOps'],
    sections: [
      { id: 'opus-configurations', title: 'How much audio is in an Opus packet?', keywords: ['frame duration', 'hybrid', 'configurations'] },
      { id: 'opus-toc', title: 'Inspect the TOC and packet duration', keywords: ['table of contents byte', 'packing code', 'CBR', 'VBR'] },
      { id: 'opus-aggregation', title: 'Aggregate sequential frames into one packet', keywords: ['packetization interval', 'latency'] },
      { id: 'opus-carriage', title: 'Find configuration, channel mapping and time in each carriage', keywords: ['OpusHead', 'OpusTags', 'ISO BMFF', 'CodecDelay', 'dOps', 'channel mapping'] },
      { id: 'ogg-packet-lacing', title: 'Reconstruct Opus packets across Ogg pages', keywords: ['local file', 'Ogg lacing', 'CRC', 'continuation'] },
      { id: 'opus-granule-trim', title: 'Compute pre-skip, granule position and end trim', keywords: ['preroll', 'EOS', 'seek', '48 kHz'] },
      { id: 'opus-loss-recovery', title: 'Decide how to play through missing intervals', keywords: ['PLC', 'FEC', 'DTX', 'packet loss concealment', 'comfort noise'] },
      { id: 'practice', title: 'Predict the playout length and recovery path', keywords: ['Opus exercise'] },
    ],
  },
  {
    slug: 'lossless-audio-compression',
    title: 'Lossless Audio Compression',
    summary: 'Follow integer prediction, Rice-coded residuals, and exact PCM reconstruction in FLAC and ALAC.',
    keywords: ['lossless', 'FLAC', 'ALAC', 'Apple Lossless', 'exact PCM'],
    sections: [
      { id: 'prediction', title: 'How can fewer bits reproduce the same PCM?', keywords: ['linear prediction', 'fixed predictor', 'warm-up samples', 'verbatim'] },
      { id: 'rice-residuals', title: 'Turn small residuals into short Rice words', keywords: ['Rice code', 'residual', 'quotient', 'zigzag', 'partition'] },
      { id: 'prediction-lab', title: 'Compare prediction, residuals and reconstructed PCM', keywords: ['residual histogram', 'reconstruction error', 'noise', 'prediction lab'] },
      { id: 'blocking-and-decorrelation', title: 'Separate time blocks, frame bytes and stereo channels', keywords: ['FLAC frame', 'variable block size', 'mid side', 'decorrelation'] },
      { id: 'alac', title: 'Follow Apple Lossless packet reconstruction', keywords: ['ALAC', 'magic cookie', 'adaptive predictor', 'escape', 'M4A', 'CAF'] },
      { id: 'integrity', title: 'Verify the encoded frame and the decoded samples', keywords: ['CRC-8', 'CRC-16', 'STREAMINFO', 'PCM MD5'] },
      { id: 'practice', title: 'Predict the cost of a new block boundary', keywords: ['warm-up cost', 'exercise'] },
    ],
  },
  {
    slug: 'audio-containers-and-bitstreams',
    title: 'Audio Containers and Bitstreams',
    summary: 'Locate audio configuration, timestamps and payload bytes across 13 formats, and inspect WAV, RF64 and Ogg Opus files locally.',
    keywords: ['audio file format', 'containers', 'bitstreams', 'MIME', 'codec string'],
    sections: [
      { id: 'format-identities', title: 'What do the labels on an audio stream identify?', keywords: ['file extension', 'media type', 'transport', 'manifest'] },
      { id: 'format-anatomy', title: 'Locate headers, timing, payload and seek data', keywords: ['PCM', 'AIFF', 'ADTS', 'LOAS', 'LATM', 'MP3', 'FLAC', 'MP4', 'M4A', 'fMP4', 'MPEG-TS', 'Matroska', 'WebM'] },
      { id: 'wave-structure', title: 'Read a WAVE form and its sample geometry', keywords: ['RIFF', 'WAV', 'chunk padding', 'fact', 'byte stride', 'byte rate', 'WAVE_FORMAT_EXTENSIBLE', 'channel mask'] },
      { id: 'local-wav', title: 'Inspect RIFF/WAV and RF64 locally', keywords: ['local WAV scanner', 'RF64', 'ds64', 'valid bits'] },
      { id: 'local-ogg-opus', title: 'Inspect Ogg pages and Opus packets locally', keywords: ['checksum', 'CRC', 'Ogg lacing', 'continuation', 'granule', 'stream serial'] },
      { id: 'practice', title: 'Predict the next chunk and sample offset', keywords: ['WAV exercise', 'chunk padding', 'sample frame'] },
    ],
  },
  {
    slug: 'audio-inside-iso-bmff-and-mp4',
    title: 'Audio Inside ISO BMFF and MP4',
    summary: 'Resolve an audio sample’s decoder configuration, byte range, decode time and edited presentation from flat MP4 tables.',
    keywords: ['M4A', 'ISO base media file format', 'audio demuxer', 'flat MP4', 'sample 10000'],
    sections: [
      { id: 'mp4-audio-track', title: 'Where does an MP4 audio track keep its bytes and clocks?', keywords: ['ftyp', 'moov', 'trak', 'soun', 'smhd', 'dref', 'mdat'] },
      { id: 'mp4-timing-and-indexes', title: 'Read table versions and map media time to movie time', keywords: ['stsc', 'stsz', 'stz2', 'stco', 'co64', 'stts', 'ctts', 'elst', 'stss', 'sample groups', 'sbgp', 'sgpd', 'composition offset'] },
      { id: 'mp4-sample-entries', title: 'Get decoder configuration from the selected entry', keywords: ['stsd', 'mp4a', 'esds', 'DecoderSpecificInfo', 'dOps', 'dac3', 'dec3', 'fLaC', 'dfLa', 'ALAC', 'QuickTime', 'chan', 'chnl'] },
      { id: 'sample-table-explorer', title: 'Look up a sample in the flat MP4 tables', keywords: ['sample table explorer', 'sample 10000', 'byte offset', 'chunk', 'BigInt'] },
      { id: 'demux-trace', title: 'Step through demuxing and seeking', keywords: ['seek', 'packet submission', 'preroll', 'DTS', 'PTS', 'track duration'] },
      { id: 'local-mp4', title: 'Inspect a local MP4 or M4A audio track', keywords: ['local MP4 inspector', 'local M4A', 'audio file', 'track selection', 'payload preview', 'box tree'] },
      { id: 'practice', title: 'Predict the byte range and presentation of sample 10,000', keywords: ['MP4 exercise', 'edited timing'] },
    ],
  },
  {
    slug: 'fragmented-mp4-and-cmaf-audio',
    title: 'Fragmented MP4 and CMAF Audio',
    summary: 'Resolve fragment defaults, decode and presentation times, and exact packet byte ranges in an editable trace or a local file.',
    keywords: ['fMP4', 'CMAF', 'initialization segment', 'media segment', 'fragment continuity'],
    sections: [
      { id: 'fragment-addressing', title: 'Resolve audio packets from fragment metadata', keywords: ['moov', 'mvex', 'trex', 'moof', 'mfhd', 'traf', 'tfhd', 'tfdt', 'trun', 'mdat'] },
      { id: 'fragment-timeline', title: 'Edit a fragment and trace its samples', keywords: ['base data offset', 'sample defaults', 'decode time', 'presentation time'] },
      { id: 'fragment-continuity', title: 'Diagnose sequence, clock and payload faults', keywords: ['continuity', 'gap', 'overlap', 'duplicate', 'discontinuity'] },
      { id: 'cmaf-audio', title: 'Distinguish CMAF switching and random access from box layout', keywords: ['CMAF switching sets', 'preroll', 'sidx', 'encryption'] },
      { id: 'local-fragment-inspection', title: 'Inspect local fragmented media', keywords: ['fragment inspector', 'm4s', 'local MP4'] },
    ],
  },
  {
    slug: 'audio-timing-and-timestamps',
    title: 'Audio Timing and Timestamps',
    summary: 'Convert positions between clock domains and compare the cumulative errors of timestamp rounding strategies.',
    keywords: ['PCM clock', 'time base', 'rational arithmetic', 'DTS', 'PTS', 'rounding'],
    sections: [
      { id: 'timestamp-domains', title: 'Identify the clock, origin and kind of every timestamp', keywords: ['sample index', 'timescale', 'duration', 'edit list'] },
      { id: 'rational-calculator', title: 'Convert positions with exact rational arithmetic', keywords: ['90 kHz', 'rescale', 'microseconds', 'signed offset'] },
      { id: 'timestamp-accumulation', title: 'Compare rounding strategies over seconds and days', keywords: ['remainder carry', 'timestamp error', 'hardware drift'] },
    ],
  },
  {
    slug: 'audio-streaming-with-dash-and-hls',
    title: 'Audio Streaming with DASH and HLS',
    summary: 'Follow audio rendition selection, whole-access-unit segment boundaries, representation switches and live delivery.',
    keywords: ['DASH', 'HLS', 'adaptive streaming', 'CMAF', 'alignment'],
    sections: [
      { id: 'audio-renditions', title: 'Select an audio rendition and locate its media', keywords: ['AdaptationSet', 'Representation', 'EXT-X-MEDIA', 'language', 'audio description'] },
      { id: 'segment-alignment', title: 'Align whole AAC units to a target segment grid', keywords: ['AAC access units', 'tfdt', 'SegmentTimeline', 'EXTINF', '93.75'] },
      { id: 'audio-representation-switch', title: 'Trace decoder setup and continuity through a switch', keywords: ['bitrate', 'channels', 'preroll', 'priming', 'MSE changeType'] },
      { id: 'audio-live-edge', title: 'Track the live edge and map discontinuities', keywords: ['partial segments', 'low latency', 'Period', 'discontinuity'] },
    ],
  },
  {
    slug: 'av-synchronization-and-clock-domains',
    title: 'A/V Synchronization and Clock Domains',
    summary: 'Map audio and video to device deadlines, inspect queue behavior, and quantify clock offset and drift.',
    keywords: ['AV sync', 'lip sync', 'master clock', 'drift', 'presentation deadline'],
    sections: [
      { id: 'clock-domains', title: 'Map capture, media and device clocks', keywords: ['monotonic clock', 'wall clock', 'clock anchor', 'capture'] },
      { id: 'audio-video-boundaries', title: 'Find shared boundaries on audio and video grids', keywords: ['NTSC', 'frame rate', 'sample rate', 'common boundaries', 'LCM'] },
      { id: 'audio-playback-scheduler', title: 'Schedule PCM consumption and video deadlines', keywords: ['encoded queue', 'decoded queue', 'jitter', 'drop repeat', 'underrun'] },
      { id: 'independent-audio-clocks', title: 'Measure initial offset and independent-clock drift', keywords: ['ppm', 'oscillator', 'resampling', 'latency'] },
    ],
  },
  {
    slug: 'encoder-delay-priming-and-padding',
    title: 'Encoder Delay, Priming and Padding',
    summary: 'Map coded units and decoded PCM to the intended presentation, and compare trim policies at independent clip joins.',
    keywords: ['encoder delay', 'algorithmic delay', 'lookahead', 'priming', 'padding', 'gapless playback'],
    sections: [
      { id: 'codec-delay', title: 'Find where the source begins in decoded output', keywords: ['decoder delay', 'overlap', 'lookahead'] },
      { id: 'priming-padding-simulator', title: 'Trace PCM through whole coded units and trim', keywords: ['sample count', 'AAC', 'Opus', 'final padding'] },
      { id: 'trim-signaling', title: 'Read trim and preroll from the container mapping', keywords: ['pre-skip', 'granule position', 'edit list', 'MP4', 'dOps', 'roll'] },
      { id: 'gapless-concatenation', title: 'Join independently encoded clips', keywords: ['gapless playback', 'clip join', 'front trim', 'end trim'] },
    ],
  },
  {
    slug: 'resampling-and-clock-drift',
    title: 'Resampling and Clock Drift',
    summary: 'Compare sample-rate converters, trace their filter state and adjust the read step between independent device clocks.',
    keywords: ['sample rate conversion', 'asynchronous resampling', 'ASRC', 'interpolation', 'decimation', 'ppm'],
    sections: [
      { id: 'resampling-ratios', title: 'Map output frames onto the input grid', keywords: ['fractional position', 'rational ratio', 'polyphase filtering'] },
      { id: 'resampling-comparison', title: 'Compare reconstructed samples and spectra', keywords: ['nearest', 'linear', 'windowed sinc', 'aliasing', 'mean squared error'] },
      { id: 'resampler-state', title: 'Carry phase and filter history across input blocks', keywords: ['fractional phase', 'buffering', 'group delay', 'flush'] },
      { id: 'clock-drift-correction', title: 'Adjust the read step between independent clocks', keywords: ['asynchronous conversion', 'ASRC', 'ppm', 'occupancy', 'underrun', 'overrun'] },
    ],
  },
  {
    slug: 'audio-processing-pipelines',
    title: 'Audio Processing Pipelines',
    summary: 'Trace encoded packets, PCM blocks and timestamps through nine processing workflows from input to final output.',
    keywords: ['transcode', 'stream copy', 'resample', 'mix', 'remap', 'live capture', 'loudness normalization'],
    sections: [
      { id: 'processing-boundaries', title: 'Choose what the pipeline has to change', keywords: ['coded payload', 'packet routing', 'PCM domain'] },
      { id: 'audio-processing-explorer', title: 'Step through audio processing pipelines', keywords: ['AV transcode', 'audio only', 'remux', 'channel remap'] },
      { id: 'pipeline-drain', title: 'Drain upstream state before finalizing downstream', keywords: ['drain order', 'buffering', 'EOF', 'FIFO', 'padding'] },
      { id: 'loudness-workflow', title: 'Measure loudness, apply gain and verify true peak', keywords: ['LUFS', 'dBTP', 'two pass', 'loudnorm', 'EBU R 128'] },
      { id: 'pipeline-ffmpeg', title: 'Connect the pipeline to FFmpeg', keywords: ['FFmpeg', 'AVPacket', 'AVFrame'] },
    ],
  },
  {
    slug: 'audio-decoding-and-playback',
    title: 'Audio Decoding and Playback',
    summary: 'Follow a selected stream through decoder state, seek and drain, then inspect a bounded PCM device ring.',
    keywords: ['audio decoder', 'PCM playback', 'device scheduling', 'ring buffer', 'real-time callback'],
    sections: [
      { id: 'decoder-setup', title: 'Turn the selected stream into timed PCM', keywords: ['demuxing', 'extradata', 'EAGAIN', 'submit retrieve'] },
      { id: 'playback-drain-seek', title: 'Drain on end of stream and reset on seek', keywords: ['decoder flush', 'preroll', 'playback generation', 'EOF'] },
      { id: 'device-scheduling', title: 'Schedule PCM for a bounded callback', keywords: ['push pull', 'DAC time', 'backpressure', 'output latency'] },
      { id: 'device-ring-buffer', title: 'Inspect ring occupancy and device callback faults', keywords: ['device buffer', 'wraparound', 'sample clock', 'underrun', 'overrun'] },
    ],
  },
  {
    slug: 'browser-audio-and-web-apis',
    title: 'Browser Audio and Web APIs',
    summary: 'Choose a browser playback architecture, trace a WebCodecs block to the output clock, and check runtime support.',
    keywords: ['HTMLMediaElement', 'Media Source Extensions', 'MSE', 'WebCodecs', 'Web Audio', 'AudioWorklet'],
    sections: [
      { id: 'browser-playback-paths', title: 'Choose who owns browser playback', keywords: ['native playback', 'MSE', 'SourceBuffer', 'MediaSource'] },
      { id: 'webcodecs-to-worklet', title: 'Follow WebCodecs audio into a worklet', keywords: ['AudioDecoder', 'AudioEncoder', 'AudioData', 'EncodedAudioChunk', 'microseconds'] },
      { id: 'browser-audio-clocks', title: 'Keep rendering work bounded and map the clocks', keywords: ['SharedArrayBuffer', 'COOP', 'COEP', 'Atomics', 'Worker', 'output timestamp'] },
      { id: 'browser-audio-probes', title: 'Probe the current browser and graph', keywords: ['MediaCapabilities', 'capability probe', 'isConfigSupported', 'canPlayType'] },
    ],
  },
  {
    slug: 'ffmpeg-audio-internals',
    title: 'FFmpeg Audio Internals',
    summary: 'Follow an audio transcode through FFmpeg source, inspect AVFrame memory and negotiated filters, and reconcile ffprobe counts.',
    keywords: ['ffmpeg', 'ffprobe', 'fftools', 'AAC', 'volume', 'libavcodec', 'libavformat', 'libavfilter'],
    sections: [
      { id: 'ffmpeg-audio-command', title: 'Trace volume, resampling and AAC encoding', keywords: ['transcode', 'AVPacket', 'AVCodecContext', 'extradata', 'MP4'] },
      { id: 'ffmpeg-frame-memory', title: 'Inspect AVFrame planes, pointers and references', keywords: ['AVSampleFormat', 'AVChannelLayout', 'AVBufferRef', 'extended_data', 'linesize'] },
      { id: 'ffmpeg-filter-negotiation', title: 'Step through negotiation, buffering and drain', keywords: ['AVAudioFifo', 'SwrContext', 'auto_aresample', 'frame_size', 'flush'] },
      { id: 'ffmpeg-audio-ffprobe', title: 'Read packets, decoded frames and trim with ffprobe', keywords: ['skip samples', 'priming', 'padding', 'duration', 'nb_samples', 'ffprobe'] },
    ],
  },
  {
    slug: 'audio-quality-and-measurement',
    title: 'Audio Quality and Measurement',
    summary: 'Compare equal-peak signals, inspect headroom and integer clipping, and choose appropriate objective and listening measurements.',
    keywords: ['level', 'energy', 'quality', 'loudness', 'clipping', 'BS.1770', 'EBU R 128'],
    sections: [
      { id: 'audio-levels', title: 'Separate digital level, acoustic pressure and energy', keywords: ['RMS', 'peak', 'dBFS', 'SPL'] },
      { id: 'equal-peak-energy', title: 'Compare waveforms with equal sample peaks', keywords: ['RMS', 'mean square', 'energy'] },
      { id: 'programme-loudness', title: 'Choose a programme loudness and true-peak meter', keywords: ['LUFS', 'LKFS', 'dBTP', 'K weighting', 'LRA', 'momentary', 'integrated', 'short-term'] },
      { id: 'clipping-headroom', title: 'Find where gain and mixing run out of headroom', keywords: ['saturation', 'clipping', 'intersample peak', 'integer overflow', 'phase'] },
      { id: 'distortion-and-listening', title: 'Measure error and test whether it is audible', keywords: ['ABX', 'SNR', 'THD', 'frequency response', 'quantization noise', 'MUSHRA', 'PEAQ'] },
    ],
  },
  {
    slug: 'performance-and-systems-engineering',
    title: 'Performance and Systems Engineering',
    summary: 'Trace a latency budget under two schedules and calculate PCM residency and traffic at high stream densities.',
    keywords: ['performance', 'latency', 'throughput', 'bandwidth', 'SIMD', 'zero copy', 'real-time'],
    sections: [
      { id: 'audio-compute-memory', title: 'Budget arithmetic and memory movement', keywords: ['SIMD', 'locality', 'complexity', 'copy', 'packed', 'planar'] },
      { id: 'realtime-audio-scheduling', title: 'Fit producer and consumer work to callback deadlines', keywords: ['ring', 'backpressure', 'threading', 'real-time', 'callback'] },
      { id: 'latency-budget', title: 'Compare serialized and overlapped latency budgets', keywords: ['algorithmic delay', 'lookahead', 'device latency', 'jitter buffer', 'throughput'] },
      { id: 'pcm-throughput', title: 'Estimate PCM storage and per-stage traffic', keywords: ['throughput calculator', 'memory bandwidth', 'buffer size', 'high density', 'multichannel'] },
    ],
  },
  {
    slug: 'audio-failure-modes-and-diagnostics',
    title: 'Audio Failure Modes and Diagnostics',
    summary: 'Find the first inconsistent boundary using PCM markers, encoded-unit and fragment timing, trim, and device-queue evidence.',
    keywords: ['diagnostics', 'troubleshooting', 'fault', 'debug audio'],
    sections: [
      { id: 'audio-fault-isolation', title: 'Find the first boundary whose evidence disagrees', keywords: ['signal probe', 'isolation'] },
      { id: 'audio-fault-bench', title: 'Inject a fault and inspect the evidence', keywords: ['100 ppm', 'missing AAC unit', 'off-by-one tick', 'endianness', 'stereo reversal', 'rate signaling', 'tfdt', 'slow producer', 'untrimmed priming'] },
      { id: 'audio-troubleshooting-cases', title: 'Troubleshooting encyclopedia', keywords: ['clicks', 'clipping', 'silence', 'pitch', 'missing channels', 'downmix cancellation', 'gapless', 'lip sync drift', 'rounding discontinuity', 'duplicate samples', 'underrun overrun', 'ADTS layout', 'sample tables', 'flushing reconfiguration'] },
      { id: 'audio-diagnostic-fixtures', title: 'Verify the diagnosis with recorded packet evidence', keywords: ['ffprobe', 'fixture', 'packet offsets', 'skip samples'] },
    ],
  },
  {
    slug: 'interactive-audio-engineering-laboratory',
    title: 'Interactive Audio Engineering Laboratory',
    summary: 'Trace one shared configuration from source PCM through codec units, media timing, trim, and a device queue.',
    keywords: ['engineering workbench', 'audio laboratory', 'audio presets', 'linked views'],
    sections: [
      { id: 'audio-workbench', title: 'Follow one configuration through the audio stack', keywords: ['waveform', 'PCM values', 'channel memory', 'spectrum', 'codec frames', 'access units', 'sample tables', 'segments', 'A/V timestamps', 'trim', 'occupancy', 'latency'] },
      { id: 'audio-workbench-mappings', title: 'Read the links and their coordinate systems', keywords: ['sample mapping', 'spectrum window', 'media timescale', 'payload budget'] },
    ],
  },
  {
    slug: audioGlossarySlug,
    title: 'Audio Glossary, Formulas and Calculators',
    summary: 'Identify the unit an API counts, then find the formula, explanation and live tool that use it.',
    keywords: ['glossary', 'terminology', 'calculator index', 'formula reference'],
    sections: [
      { id: 'audio-unit-disambiguation', title: 'Which unit does this name refer to?', keywords: ['overloaded audio terms'] },
      { id: 'audio-glossary', title: 'Glossary by letter and topic' },
      { id: 'audio-calculator-index', title: 'Calculator index', keywords: ['audio equations', 'worked examples'] },
    ],
  },
] as const satisfies readonly AudioChapterMetadata[]

export const firstAudioChapter = audioChapters[0].slug

export function audioChapterHref(chapterSlug: string, anchor?: string) {
  return `/audio/${encodeURIComponent(chapterSlug)}${anchor ? `#${encodeURIComponent(anchor)}` : ''}`
}

export function audioChapterNeighbors<Chapter extends AudioChapterMetadata>(
  chapters: readonly Chapter[], slug: string | undefined,
): { chapter: Chapter; previous?: Chapter; next?: Chapter } | undefined {
  const index = chapters.findIndex((chapter) => chapter.slug === slug)
  if (index < 0) return undefined
  return { chapter: chapters[index], previous: chapters[index - 1], next: chapters[index + 1] }
}

export function buildAudioSearchIndex(
  chapters: readonly AudioChapterMetadata[],
  additionalRecords: readonly AudioSearchRecord[] = [],
): AudioSearchRecord[] {
  return [
    ...chapters.flatMap((chapter): AudioSearchRecord[] => [
      { kind: 'Chapter', title: chapter.title, chapterSlug: chapter.slug, context: chapter.summary, keywords: chapter.keywords },
      ...chapter.sections.map((section): AudioSearchRecord => ({
        kind: 'Section',
        title: section.title,
        chapterSlug: chapter.slug,
        anchor: section.id,
        context: chapter.title,
        keywords: section.keywords,
      })),
    ]),
    ...additionalRecords,
  ]
}

export function audioSearchTerms(value: string): string[] {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .match(/\bmp4a\.[0-9a-f]{2}\.\d+\b|[\p{L}\p{N}]+/gu) ?? []
}

export function audioSearchTermMatches(word: string, term: string) {
  return term.includes('.') ? word === term : word.startsWith(term)
}

export function searchAudioReference(records: readonly AudioSearchRecord[], query: string) {
  const terms = audioSearchTerms(query)
  if (!terms.length) return []

  return records.flatMap((record, order) => {
    const title = audioSearchTerms(record.title)
    const fields = [...title, ...audioSearchTerms([record.chapterSlug, record.kind, record.context, ...(record.keywords ?? [])].join(' '))]
    if (!terms.every((term) => fields.some((word) => audioSearchTermMatches(word, term)))) return []

    const score = terms.reduce((sum, term) => sum + (title.includes(term) ? 3 : title.some((word) => word.startsWith(term)) ? 2 : 1), 0)
    return [{ record, order, score }]
  }).sort((a, b) => b.score - a.score || a.order - b.order).map(({ record }) => record)
}
