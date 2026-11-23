export type RegionKind = 'header' | 'config' | 'payload' | 'timing' | 'directory'

type AnatomyRegion = readonly [label: string, length: number, kind: RegionKind, detail: string]

interface Anatomy {
  id: string
  name: string
  example: string
  regions: readonly AnatomyRegion[]
  timing: string
  seek: string
  sources: readonly (readonly [title: string, href: string])[]
}

export const riffSource = ['IBM and Microsoft, Multimedia Programming Interface and Data Specifications 1.0 (1991)', 'https://tactilemedia.com/info/MCI_Control_Info.html'] as const
export const rf64Source = ['EBU Tech 3306 v1.1 (2009), §3 and Annex A', 'https://tech.ebu.ch/docs/tech/tech3306v1_1.pdf'] as const
export const waveExtensibleSource = ['Microsoft, WAVEFORMATEXTENSIBLE', 'https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ksmedia/ns-ksmedia-waveformatextensible'] as const
const oggSource = ['RFC 3533, Ogg encapsulation v0', 'https://www.rfc-editor.org/rfc/rfc3533.html'] as const
const opusSource = ['RFC 7845, Ogg Opus mapping', 'https://www.rfc-editor.org/rfc/rfc7845.html'] as const
const bmffSource = ['ISO/IEC 14496-12:2026, ISO Base Media File Format', 'https://www.iso.org/standard/85596.html'] as const
const mpeg4AudioSource = ['ISO/IEC 14496-3:2019, MPEG-4 Audio', 'https://www.iso.org/standard/76383.html'] as const

export const audioContainerAnatomies: readonly Anatomy[] = [
  {
    id: 'pcm', name: 'Raw PCM', example: 'Four stereo sample frames, signed 16-bit little-endian, at 48 kHz.',
    regions: [
      ['PCM frames 0–1', 8, 'payload', 'Each frame contains two consecutive 2 B channel values. The first left and right values occupy [0, 2) and [2, 4).'],
      ['PCM frames 2–3', 8, 'payload', 'Frame 2 begins at byte 8. The sample rate, channel order, numerical format and byte order all come from the caller.'],
    ],
    timing: 'Frame n begins at n / 48,000 s. The bytes carry no timestamps.',
    seek: 'With an externally known byte stride of 4 B/frame, frame n starts at byte 4 × n.',
    sources: [waveExtensibleSource],
  },
  {
    id: 'riff', name: 'RIFF/WAV', example: 'Classic stereo 16-bit PCM WAVE with a three-byte JUNK chunk.',
    regions: [
      ['RIFF / WAVE', 12, 'header', 'RIFF ID, 32-bit little-endian form size, and WAVE type. Form end = 8 + form size.'],
      ['fmt chunk header', 8, 'header', 'FourCC and little-endian uint32 length, excluding the header and any pad.'],
      ['fmt fields', 16, 'config', 'PCM tag, channels, sample rate, average bytes per second, block alignment, and bits per sample.'],
      ['JUNK header + data', 11, 'header', 'An 8 B chunk header followed by 3 B of opaque data.'],
      ['JUNK pad', 1, 'header', 'One alignment byte advances the next chunk to an even offset.'],
      ['data header', 8, 'header', 'The size declares the sample payload length.'],
      ['PCM data', 24, 'payload', 'Six sample frames at 4 B/frame. A non-PCM format can use a separate fact chunk for a sample count.'],
    ],
    timing: '6 frames / 48,000 Hz is 125 µs at the sample clock.',
    seek: 'PCM frame n is at data payload start + n × blockAlign. Optional cue markers describe positions within the audio.',
    sources: [riffSource, waveExtensibleSource],
  },
  {
    id: 'rf64', name: 'RF64', example: 'A small RF64 form with a fixed ds64 block and no table entries.',
    regions: [
      ['RF64 / WAVE', 12, 'header', 'The form size field contains the 0xffffffff sentinel.'],
      ['ds64 header', 8, 'header', 'First chunk immediately following WAVE.'],
      ['ds64 fields', 28, 'directory', 'Three little-endian uint64s hold RIFF size, data size and sample count. A uint32 table length can introduce 12 B entries for other large chunks.'],
      ['fmt chunk', 24, 'config', '8 B chunk header plus a 16 B PCM format payload in this example.'],
      ['data header', 8, 'header', 'The sentinel here resolves through the ds64 dataSize field.'],
      ['PCM data', 24, 'payload', 'The same PCM storage layout as the matching RIFF/WAV format.'],
    ],
    timing: 'Use the fmt sample rate and the data frame count. ds64 carries a 64-bit sample count field.',
    seek: 'Use the WAV frame-stride calculation with exact large byte offsets. The ds64 table resolves sizes, while cue or r64m markers can label positions.',
    sources: [rf64Source],
  },
  {
    id: 'aiff', name: 'AIFF', example: 'AIFF 1.3 with stereo 16-bit PCM, no SSND offset, and six sample frames.',
    regions: [
      ['FORM / AIFF', 12, 'header', 'IFF form ID, big-endian size and AIFF form type.'],
      ['COMM chunk', 26, 'config', '8 B header and 18 B with channels, frame count, sample size and 80-bit extended sample rate. AIFF-C has additional compression fields.'],
      ['SSND header', 16, 'header', 'Chunk header followed by the offset and blockSize fields, both zero here.'],
      ['PCM data', 24, 'payload', 'Big-endian PCM starts after the offset bytes indicated in SSND.'],
    ],
    timing: 'COMM sample frames and sample rate define duration.',
    seek: 'Calculate the byte address from the SSND sample origin plus frame stride. An optional MARK chunk identifies sample positions.',
    sources: [['Apple, Audio Interchange File Format 1.3 (1989)', 'https://www.mmsp.ece.mcgill.ca/Documents/AudioFormats/AIFF/Docs/AIFF-1.3.pdf']],
  },
  {
    id: 'adts', name: 'ADTS', example: 'One unprotected ADTS frame carrying a single AAC-LC raw data block.',
    regions: [
      ['ADTS header', 7, 'config', 'Syncword, profile, sample-rate index, channel configuration, frame length, fullness and raw-block count. CRC layout depends on protection and block count.'],
      ['AAC raw data block', 93, 'payload', 'The 100 B ADTS frame length includes the header. The raw AAC block carries coded audio syntax.'],
    ],
    timing: 'For this 1,024-sample AAC-LC block at 48 kHz, the duration is 64/3 ms. A carried timestamp would come from an outer transport.',
    seek: 'Follow validated sync and frame lengths. Build a frame/byte index for random access to variable-size streams.',
    sources: [mpeg4AudioSource],
  },
  {
    id: 'loas', name: 'LATM/LOAS', example: 'One LOAS AudioSyncStream unit around a 40 B LATM AudioMuxElement.',
    regions: [
      ['LOAS sync + length', 3, 'header', '11-bit syncword and 13-bit AudioMuxElement length.'],
      ['AudioMuxElement', 40, 'payload', 'This bit-level region includes useSameStreamMux, StreamMuxConfig when signaled, PayloadLengthInfo and PayloadMux. Config can carry AudioSpecificConfig.'],
    ],
    timing: 'StreamMuxConfig and the codec determine framing and duration. In an outer transport, use its timestamps where present.',
    seek: 'Scan LOAS sync and length, keeping the needed LATM configuration state. LATM by itself describes the multiplex; LOAS adds sync framing.',
    sources: [mpeg4AudioSource, ['RFC 6416 §4, LATM configuration in RTP', 'https://www.rfc-editor.org/rfc/rfc6416.html#section-4']],
  },
  {
    id: 'mp3', name: 'MP3 elementary', example: 'One MPEG-1 Layer III frame at 128 kb/s, 44.1 kHz, stereo, no padding or CRC.',
    regions: [
      ['Frame header', 4, 'config', 'Contains sync, MPEG version, layer, CRC flag, rate and bitrate indices, padding and channel mode.'],
      ['Side information', 32, 'header', 'MPEG-1 stereo Layer III side information includes main_data_begin, a backward dependency into the bit reservoir.'],
      ['Main data / ancillary', 381, 'payload', 'The frame totals floor(144 × 128,000 / 44,100) = 417 B. The decoder may need preceding frame bytes.'],
    ],
    timing: '1,152 samples / 44,100 Hz per frame for this MPEG-1 Layer III example.',
    seek: 'Scan valid frame headers and accumulate sample counts, or use a seek table when provided. Include enough previous bytes to satisfy the reservoir.',
    sources: [['ISO/IEC 11172-3:1993, MPEG-1 Audio', 'https://www.iso.org/standard/22412.html'], ['RFC 5219 §3, MP3 reservoir and frame dependencies', 'https://www.rfc-editor.org/rfc/rfc5219.html#section-3']],
  },
  {
    id: 'ogg', name: 'Ogg', example: 'One Ogg audio data page with laces [255, 0, 42]. The OpusHead and OpusTags packets occur on earlier pages.',
    regions: [
      ['Ogg page header', 27, 'timing', 'Capture pattern, version, flags, signed granule, stream serial, sequence, CRC and lace count.'],
      ['Lacing table', 3, 'directory', 'A 255 lace holds the packet open. The zero ends that packet without consuming any body bytes. The 42 lace ends the next packet.'],
      ['Page body', 297, 'payload', 'The body is 255 + 0 + 42 B. A packet may begin on an earlier page or continue to a later page.'],
    ],
    timing: 'The codec mapping defines what a page granule means. Ogg Opus uses 48,000 ticks/s and reports −1 on a page with no completed packet.',
    seek: 'Find a nearby page by its granule, then recover timing and packet boundaries according to the codec mapping and decode its required preroll.',
    sources: [oggSource, opusSource],
  },
  {
    id: 'flac', name: 'Native FLAC', example: 'A native FLAC prefix with STREAMINFO and a SEEKTABLE containing two seek points, followed by a frame.',
    regions: [
      ['fLaC', 4, 'header', 'Native FLAC marker.'],
      ['STREAMINFO', 38, 'config', '4 B metadata block header plus a 34 B payload with stream-wide fields, total samples and PCM MD5.'],
      ['SEEKTABLE', 40, 'directory', '4 B metadata block header and two 18 B seek points with sample numbers, relative frame offsets and frame sample counts.'],
      ['First FLAC frame', 80, 'payload', 'Illustrative encoded frame size. The frame contains a header, coded subframes and a frame CRC.'],
    ],
    timing: 'STREAMINFO gives rate. The frame header identifies a frame number for fixed blocking or a sample number for variable blocking.',
    seek: 'Use optional SEEKTABLE points relative to the first frame or locate frame sync and validate headers.',
    sources: [['RFC 9639 §§7–9, native FLAC', 'https://www.rfc-editor.org/rfc/rfc9639.html#section-7']],
  },
  {
    id: 'mp4', name: 'MP4/M4A', example: 'One flat ISO BMFF audio file with a front-loaded moov. Box sizes here illustrate the byte layout.',
    regions: [
      ['ftyp', 24, 'header', 'Brands identify file format compatibility. Each ordinary top-level box starts with size and type.'],
      ['moov', 640, 'directory', 'Track sample tables in moov include stsd config, stts durations, stsc sample-to-chunk mapping, stsz sizes, and stco or co64 chunk offsets.'],
      ['mdat header', 8, 'header', 'The box locates a byte extent that can contain media from multiple tracks.'],
      ['mdat body', 384, 'payload', 'The sample tables select each audio sample byte range within the media data.'],
    ],
    timing: 'Use stts durations in the mdhd track timescale. An edit list can map media time into movie presentation time.',
    seek: 'Map time to a sample, sample to its chunk, then add sample sizes within the chunk. moov can also occur after mdat.',
    sources: [bmffSource],
  },
  {
    id: 'fmp4', name: 'fMP4', example: 'One MSE media segment after an initialization segment with ftyp and moov.',
    regions: [
      ['styp', 24, 'header', 'Optional segment type box in this byte-stream mapping.'],
      ['moof', 104, 'timing', 'traf carries tfhd defaults, tfdt base decode time, and trun sample run fields or inherited defaults. Config comes from the initialization segment sample description.'],
      ['mdat header', 8, 'header', 'Marks the media data box following this movie fragment.'],
      ['mdat body', 256, 'payload', 'Resolve the fragment base, run offset and sample lengths to locate each audio sample.'],
    ],
    timing: 'Start with tfdt and add sample durations in track ticks. Apply applicable composition and edit mappings for presentation.',
    seek: 'An optional sidx gives indexed subsegment positions and time. A manifest may supply segment references from outside the file.',
    sources: [bmffSource, ['W3C, ISO BMFF MSE Byte Stream Format (Group Note, 2026)', 'https://www.w3.org/TR/2026/NOTE-mse-byte-stream-format-isobmff-20261109/']],
  },
  {
    id: 'ts', name: 'MPEG-TS', example: 'Three 188 B transport packets: PAT, PMT, then the start of one audio PES with a PTS.',
    regions: [
      ['PAT packet', 188, 'directory', 'PID 0 identifies program numbers and their PMT PIDs.'],
      ['PMT packet', 188, 'config', 'The PMT identifies elementary PIDs, stream types and the PCR PID. Decoder config can also be carried in the audio framing.'],
      ['TS header', 4, 'header', 'Starts with 0x47 and encodes PID, adaptation/payload control, and continuity counter. No adaptation field in this third packet.'],
      ['PES header + PTS', 14, 'timing', 'A PES start header with a five-byte PTS field. Transport packets and PES boundaries are separate.'],
      ['Audio bytes', 170, 'payload', 'Remaining bytes of this transport packet. The PES may continue in other packets with the same PID.'],
    ],
    timing: 'PTS uses 90 kHz ticks, while PCR conveys the transport clock. An AAC or other codec frame has its own sample clock.',
    seek: 'A recorded stream can use an external time-to-byte index. Reacquire program signaling and find suitable PES/frame boundaries.',
    sources: [['ITU-T H.222.0 (06/2021), MPEG-2 Systems', 'https://www.itu.int/rec/T-REC-H.222.0-202106-S/en']],
  },
  {
    id: 'matroska', name: 'Matroska/WebM', example: 'A modeled EBML/Segment prefix, one Cluster containing audio, and optional Cues. WebM restricts the Matroska-derived structure and codecs.',
    regions: [
      ['EBML + Segment header', 40, 'header', 'EBML element IDs and sizes use variable-width integers. DocType declares matroska or webm.'],
      ['Info + Tracks', 112, 'config', 'Info carries TimestampScale. TrackEntry carries CodecID, optional CodecPrivate, Audio fields and mapping-dependent delay and seek preroll.'],
      ['Cluster header and timestamp', 12, 'timing', 'The cluster timestamp anchors a signed relative timestamp carried in each block.'],
      ['Audio Block', 96, 'payload', 'Block/SimpleBlock carries a track number and media data. Optional block lacing groups frames.'],
      ['Cues', 36, 'directory', 'Cue positions reference clusters using segment-relative offsets. A SeekHead can locate top-level elements.'],
    ],
    timing: 'Interpret cluster and relative block timestamps using the applicable scale, then account for codec delay and discard padding where present.',
    seek: 'Use Cues to locate the relevant cluster and apply the codec mapping’s preroll.',
    sources: [['RFC 9559, Matroska container', 'https://www.rfc-editor.org/rfc/rfc9559.html'], ['WebM Project, Container Guidelines', 'https://www.webmproject.org/docs/container/']],
  },
]

export function locateAnatomyRegions(regions: readonly AnatomyRegion[]) {
  let start = 0
  return regions.map(([label, length, kind, detail]) => {
    const range = { label, start, end: start + length, kind, detail }
    start = range.end
    return range
  })
}
