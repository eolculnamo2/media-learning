import type { Mp4SampleDescription, Mp4SampleTables } from './mp4SampleTable.ts'
import { parseAudioSpecificConfig } from './audioSpecificConfig.ts'

interface ExampleDescription extends Mp4SampleDescription {
  readonly configBox: string
  readonly config: string
  readonly summary: string
}

interface Example {
  readonly id: string
  readonly name: string
  readonly provenance: string
  readonly source?: { readonly title: string; readonly href: string }
  readonly initialSample: number
  readonly prerollPackets: number
  readonly tables: Mp4SampleTables<ExampleDescription>
}

function aacDescription(bytes: Uint8Array): ExampleDescription {
  const info = parseAudioSpecificConfig(bytes)
  return {
    format: 'mp4a',
    dataReferenceIndex: 1,
    configBox: 'esds → DecoderSpecificInfo → AudioSpecificConfig',
    config: Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' '),
    summary: `AAC-LC · ${info.coreRateHz} Hz · ${info.coreChannels === 1 ? 'mono' : 'stereo'} · ${info.coreSamplesPerAccessUnit} PCM frames per access unit`,
  }
}

const mdatStart = 4096n
const aacChunkCount = 1253
const aacSampleCount = 10_008
const local = [{ selfContained: true }]

export const mp4SampleExamples: readonly Example[] = [
  {
    id: 'aac',
    name: 'AAC-LC · interleaved chunks',
    provenance: 'Modeled 48 kHz AAC-LC track with synthetic 280–399 B access units and gaps between chunks for other data. The description switches from stereo to mono on a chunk boundary.',
    initialSample: 10_000,
    prerollPackets: 0,
    tables: {
      movieTimescale: 1000,
      mediaTimescale: 48_000,
      descriptions: [aacDescription(Uint8Array.of(0x11, 0x90)), aacDescription(Uint8Array.of(0x11, 0x88))],
      dataReferences: local,
      sizes: { kind: 'stsz', sizes: Array.from({ length: aacSampleCount }, (_, i) => 280 + ((i + 1) * 17) % 120) },
      chunkOffsets: { kind: 'stco', entries: Array.from({ length: aacChunkCount }, (_, i) => mdatStart + 4096n * BigInt(i)) },
      stsc: [
        { firstChunk: 1, samplesPerChunk: 8, descriptionIndex: 1 },
        { firstChunk: 1250, samplesPerChunk: 4, descriptionIndex: 2 },
      ],
      stts: [{ count: aacSampleCount, delta: 1024 }],
      edits: { version: 0, entries: [{ segmentDuration: 213_480n, mediaTime: 1024n, mediaRate: 1 }] },
      mdatPayloads: [{ start: mdatStart, end: mdatStart + BigInt(aacChunkCount) * 4096n }],
    },
  },
  {
    id: 'opus',
    name: 'Opus · published Xiph example',
    provenance: 'Metadata transcribed from the Xiph mapping’s §4.7 example. Its two chunks carry 40 ms packets, with a 312-tick lead trim, an end trim and a two-packet roll group.',
    source: { title: 'Xiph Opus carriage mapping §4.7', href: 'https://www.opus-codec.org/docs/opus_in_isobmff.html' },
    initialSample: 8,
    prerollPackets: 2,
    tables: {
      movieTimescale: 48_000,
      mediaTimescale: 48_000,
      descriptions: [{
        format: 'Opus', dataReferenceIndex: 1, configBox: 'dOps',
        config: '00 06 01 38 00 00 bb 80 00 00 01 04 02 00 04 01 02 03 05',
        summary: 'Version 0 · 6 output channels · 312 pre-skip · 48,000 Hz input · 0 gain · family 1 with 4 streams and 2 coupled streams',
      }],
      dataReferences: local,
      sizes: { kind: 'stsz', sizes: [977, 938, 939, 938, 934, 945, 948, 956, 955, 930, 933, 934, 972, 977, 958, 949, 962, 848] },
      chunkOffsets: { kind: 'stco', entries: [797n, 13_096n] },
      stsc: [
        { firstChunk: 1, samplesPerChunk: 13, descriptionIndex: 1 },
        { firstChunk: 2, samplesPerChunk: 5, descriptionIndex: 1 },
      ],
      stts: [{ count: 18, delta: 1920 }],
      edits: { version: 0, entries: [{ segmentDuration: 33_600n, mediaTime: 312n, mediaRate: 1 }] },
      mdatPayloads: [{ start: 797n, end: 17_790n }],
    },
  },
  {
    id: 'compact',
    name: 'Compact sizes · signed offsets',
    provenance: 'Synthetic table test vector. It combines 16-bit compact sizes, two decode deltas, signed composition offsets, a leading empty edit and 64-bit positions above 2⁵³.',
    initialSample: 3,
    prerollPackets: 0,
    tables: {
      movieTimescale: 1000,
      mediaTimescale: 48_000,
      descriptions: [aacDescription(Uint8Array.of(0x11, 0x90))],
      dataReferences: local,
      sizes: { kind: 'stz2', fieldSize: 16, sizes: [310, 291, 395, 285, 326, 180] },
      chunkOffsets: { kind: 'co64', entries: [9_007_199_254_741_001n, 9_007_199_254_742_001n, 9_007_199_254_743_001n] },
      stsc: [{ firstChunk: 1, samplesPerChunk: 2, descriptionIndex: 1 }],
      stts: [{ count: 5, delta: 1024 }, { count: 1, delta: 960 }],
      ctts: { version: 1, runs: [{ count: 2, offset: -48 }, { count: 4, offset: 0 }] },
      edits: { version: 1, entries: [
        { segmentDuration: 20n, mediaTime: -1n, mediaRate: 1 },
        { segmentDuration: 125n, mediaTime: 0n, mediaRate: 1 },
      ] },
      mdatPayloads: [{ start: 9_007_199_254_741_001n, end: 9_007_199_254_743_507n }],
    },
  },
  {
    id: 'common',
    name: 'Stereo PCM · common sample size',
    provenance: 'Modeled stereo signed 16-bit PCM at 48 kHz. Each sample is one interleaved PCM frame and has the same 4 B size. The track groups frames in chunks of 480.',
    source: { title: 'ISO/IEC 23003-5:2020 §5', href: 'https://cdn.standards.iteh.ai/samples/77752/a17f98e0bb664a939b031b6a969995d9/ISO-IEC-23003-5-2020.pdf#page=6' },
    initialSample: 481,
    prerollPackets: 0,
    tables: {
      movieTimescale: 1000,
      mediaTimescale: 48_000,
      descriptions: [{ format: 'ipcm', dataReferenceIndex: 1, configBox: 'pcmC', config: '01 10',
        summary: 'Modeled PCM configuration fields · little-endian · 16 bits per channel value' }],
      dataReferences: local,
      sizes: { kind: 'stsz', count: 960, commonSize: 4 },
      chunkOffsets: { kind: 'stco', entries: [4096n, 8192n] },
      stsc: [{ firstChunk: 1, samplesPerChunk: 480, descriptionIndex: 1 }],
      stts: [{ count: 960, delta: 1 }],
      mdatPayloads: [{ start: 4096n, end: 10_112n }],
    },
  },
]
