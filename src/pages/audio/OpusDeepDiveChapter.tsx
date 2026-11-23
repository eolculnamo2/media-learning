import { Link } from 'react-router'
import { OggPacketExplorer } from '../../components/audio/OggPacketExplorer'
import { OpusAggregationLab, OpusPacketInspector } from '../../components/audio/OpusPacketInspector'
import { OpusLossLab, OpusTrimLab } from '../../components/audio/OpusTimingLabs'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './OpusDeepDiveChapter.css'

const sources = {
  coding: ['RFC 6716 (2012), §2', 'https://www.rfc-editor.org/rfc/rfc6716.html#section-2'],
  packing: ['RFC 6716 (2012), §3', 'https://www.rfc-editor.org/rfc/rfc6716.html#section-3'],
  multistream: ['RFC 6716 (2012), Appendix B', 'https://www.rfc-editor.org/rfc/rfc6716.html#appendix-B'],
  ogg: ['RFC 3533 (2003), §6', 'https://www.rfc-editor.org/rfc/rfc3533.html#section-6'],
  oggPages: ['RFC 7845 (2016), §3', 'https://www.rfc-editor.org/rfc/rfc7845.html#section-3'],
  granule: ['RFC 7845 (2016), §4', 'https://www.rfc-editor.org/rfc/rfc7845.html#section-4'],
  headers: ['RFC 7845 (2016), §5', 'https://www.rfc-editor.org/rfc/rfc7845.html#section-5'],
  mp4: ['Xiph Opus in ISO BMFF, draft v0.6.8, §§4.3–4.4', 'https://opus-codec.org/docs/opus_in_isobmff.html'],
  bmff: ['ISO/IEC 14496-12:2026', 'https://www.iso.org/standard/85596.html?browse=ics'],
  matroska: ['Matroska A_OPUS mapping', 'https://www.matroska.org/technical/codec_specs.html#a_opus'],
  discard: ['RFC 9559 (2024), §5.1.3.5.7', 'https://www.rfc-editor.org/rfc/rfc9559.html#section-5.1.3.5.7'],
  rtp: ['RFC 7587 (2015), §4', 'https://www.rfc-editor.org/rfc/rfc7587.html#section-4'],
  recovery: ['RFC 7587 (2015), §§3.1.3 and 3.3', 'https://www.rfc-editor.org/rfc/rfc7587.html#section-3.1.3'],
  plc: ['RFC 6716 (2012), §4.4', 'https://www.rfc-editor.org/rfc/rfc6716.html#section-4.4'],
} as const

function Source({ id }: { id: keyof typeof sources }) {
  const [label, href] = sources[id]
  return <a href={href}>{label}</a>
}

const configurations = [
  ['0–11', 'SILK', 'Narrowband, medium-band, wideband', '10, 20, 40, 60', '480, 960, 1,920, 2,880'],
  ['12–15', 'Hybrid', 'Super-wideband, fullband', '10, 20', '480, 960'],
  ['16–31', 'CELT', 'Narrowband, wideband, super-wideband, fullband', '2.5, 5, 10, 20', '120, 240, 480, 960'],
]

export default function OpusDeepDiveChapter() {
  return <div className="opus-chapter">
    <AudioSection id="opus-configurations" title="How much audio is in an Opus packet?">
      <p>Read the configuration and frame-count code from the table of contents (TOC) byte. The configuration determines the coding mode, audio bandwidth and frame duration. The stereo bit describes the channels coded for that stream in this packet. The packet carries sequential frames with one configuration and spans at most 120 ms. A container can pack multiple streams in parallel for surround. <Source id="packing" /> · <Source id="multistream" /></p>
      <p>SILK uses linear prediction and is designed for speech. CELT uses a low-delay MDCT and is suitable for music and short interactive frames. Hybrid mode uses SILK for the lower band and CELT above it, sharing the packet’s bit budget. Audio bandwidth describes the encoded frequency range. The reference decoder can output PCM at 8, 12, 16, 24 or 48 kHz regardless of the packet’s bandwidth. <Source id="coding" /> · <Source id="headers" /></p>
      <div className="opus-table-scroll" role="region" aria-label="Opus TOC configuration groups" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Configuration</th><th scope="col">Mode</th><th scope="col">Bandwidth</th><th scope="col">Frame ms</th><th scope="col">Ticks at 48 kHz</th></tr></thead>
          <tbody>{configurations.map(([indices, ...fields]) => <tr key={indices}><th scope="row">{indices}</th>{fields.map((field) => <td key={field}>{field}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p>For example, configuration 31 yields 20 ms per frame. Two frames give 1,920 ticks at 48 kHz. The same 40 ms interval yields 960 sample frames at a 24 kHz decoder output, or 1,920 scalar values if that output is stereo. This distinction matters when an RTP clock, file granule, and PCM buffer all describe the same interval. <Source id="packing" /> · <Source id="rtp" /></p>
    </AudioSection>

    <AudioSection id="opus-toc" title="Inspect the TOC and packet duration">
      <p>Code 0 uses the remaining payload for one frame. Code 1 splits it equally across two frames. Code 2 sends the first compressed length and derives the second from the packet boundary. Code 3 adds a frame-count byte, chooses equal or variable compressed sizes and can signal padding. The ordinary framing relies on an enclosing boundary, such as the RTP payload length or the reconstructed Ogg packet size. A zero-byte frame is permitted by Opus framing. An entirely empty audio packet is malformed. <Source id="packing" /> · <Source id="oggPages" /></p>
      <OpusPacketInspector />
    </AudioSection>

    <AudioSection id="opus-aggregation" title="Aggregate sequential frames into one packet">
      <p>At 20 ms per frame, sending three frames per packet reduces the packet rate from 50/s to 16⅔/s. A sender assembling those frames in real time waits 40 ms beyond the first frame’s completion, and a missing packet now covers 60 ms of audio. Those values describe packetization and its loss span. Codec lookahead, network and playout buffering add their own delay. <Source id="coding" /> · <Source id="rtp" /></p>
      <OpusAggregationLab />
    </AudioSection>

    <AudioSection id="opus-carriage" title="Find configuration, channel mapping and time in each carriage">
      <p><code>OpusHead</code> carries the version, output channel count, pre-skip, original input rate, output gain in 1/256 dB and channel mapping family. Its multibyte values are little-endian. <code>OpusTags</code> carries a UTF-8 vendor string and length-prefixed user comments, with optional trailing data. The input rate is source metadata. <Source id="headers" /></p>
      <p>Mapping family 0 has one coded stream and a mono or stereo output. Family 1 defines surround speaker order for up to eight outputs. For 5.1, that order is front left, front center, front right, rear left, rear right and LFE. The mapping table routes decoded channels to those output slots. Two coupled streams and two mono streams yield six decoded channels with four TOCs for each enclosing packet. Multistream writes self-delimiting Opus packets for all but the last stream. The streams run concurrently and must span the same duration. Family 255 defines no speaker identities, and mapping index 255 supplies silence. <Source id="headers" /> · <Source id="multistream" /></p>
      <div className="opus-table-scroll" role="region" aria-label="Opus carriage comparison" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Carriage</th><th scope="col">Configuration and units</th><th scope="col">Timing, seeking and trim</th></tr></thead>
          <tbody>
            <tr><th scope="row">Ogg</th><td><code>OpusHead</code> and <code>OpusTags</code> are the first two packets. Page laces reconstruct packet boundaries.</td><td>Granule positions and pre-skip count at 48 kHz. The EOS granule can trim tail samples. Seek pre-roll is normally at least 3,840 ticks. <Source id="granule" /></td></tr>
            <tr><th scope="row">MP4 / fMP4</th><td><code>Opus</code> sample entry with version-0 <code>dOps</code>. The box carries output channels, pre-skip, input rate, gain and mapping in big-endian field order, without an <code>OpusHead</code> signature.</td><td>PreSkip uses 48 kHz units. Media sample durations use the track timescale, commonly 48 kHz. The Xiph draft assigns presentation trim to the edit list and uses negative <code>roll_distance</code> in container samples for pre-roll. Its final sample duration can reflect valid PCM. <Source id="mp4" /> · <Source id="bmff" /></td></tr>
            <tr><th scope="row">Matroska</th><td><code>A_OPUS</code> puts the Opus identification header in <code>CodecPrivate</code>. It stores coded packets in blocks.</td><td><code>CodecDelay</code> translates pre-skip to nanoseconds. <code>SeekPreRoll</code> is usually 80,000,000 ns. Positive block <code>DiscardPadding</code> can discard tail audio in ns. <Source id="matroska" /> · <Source id="discard" /></td></tr>
            <tr><th scope="row">RTP</th><td>One Opus packet per RTP payload. SDP uses <code>opus/48000/2</code> for the standard mapping, with the packet TOC declaring mono or stereo.</td><td>RTP timestamps refer to the first sample in the encoded packet and always use 48 kHz ticks. Sequence numbers advance per transmitted RTP packet. <Source id="rtp" /></td></tr>
          </tbody>
        </table>
      </div>
      <p>Follow the <Link to="/boxes">MP4 box explorer</Link>, or compare the <Link to={audioChapterHref('audio-codec-encyclopedia', 'codec-opus')}>Opus codec record</Link>.</p>
    </AudioSection>

    <AudioSection id="ogg-packet-lacing" title="Reconstruct Opus packets across Ogg pages">
      <p>Read each page’s serial, sequence and lacing table. A lace of 255 continues a packet. A smaller value ends it. A packet exactly 255 bytes long needs a following zero lace, potentially on the next page. The continuation flag means the first lace belongs to a packet started earlier. The granule applies to the last packet ending on that page. A page spanned by an unfinished packet uses −1. <Source id="ogg" /> · <Source id="oggPages" /> · <Source id="granule" /></p>
      <p>The four-page example has synthetic payload bytes. Focus the 255-byte packet and find its zero-byte terminator. For a local file, the browser reads at most 512 KiB across 128 pages and 1,024 complete packets. It checks page CRCs and follows one contiguous logical stream from byte zero. Scanning stops on gaps, invalid framing, or unsupported chaining and multiplexing. Results show page and packet structure, and derive Opus timing for mapping families 0, 1, and 255. File bytes stay in the browser. <Source id="ogg" /> · <Source id="headers" /></p>
      <OggPacketExplorer />
    </AudioSection>

    <AudioSection id="opus-granule-trim" title="Compute pre-skip, granule position and end trim">
      <p>Count granule and pre-skip in PCM samples per channel at 48 kHz. Subtract pre-skip from a page granule to get its PCM position. Decode the entire initial interval and discard the first pre-skip samples. The first audio page can anchor a nonzero initial granule if its granule exceeds the duration of packets ending there. On the EOS page, the granule can fall before the decoded end to signal tail discard. <Source id="granule" /></p>
      <p>In a ten-packet stream at 20 ms per packet, the decoder covers 9,600 samples per channel. With 312 ticks of pre-skip and an EOS granule of 8,952, the presentation length is 8,640 samples, exactly 180 ms. A midstream seek backs up at least 3,840 ticks when possible, decodes from an available earlier packet boundary and discards up to the target. Near the beginning, decode from stream start and apply pre-skip as usual. <Source id="granule" /></p>
      <OpusTrimLab />
    </AudioSection>

    <AudioSection id="opus-loss-recovery" title="Decide how to play through missing intervals">
      <p>Packet-loss concealment (PLC) synthesizes output from decoder state when a payload is unavailable. Opus’s voice coding can instead use in-band FEC, which puts redundant information for the preceding packet in the next one. Recovery requires that payload to arrive before the playout deadline and carry the redundancy. A jitter buffer may spend an extra frame interval to use it. For a two-packet loss burst, the next packet can help with the second loss, while the first falls back to PLC. <Source id="plc" /> · <Source id="recovery" /></p>
      <p>Discontinuous transmission (DTX) suppresses some packets during silence. The next transmitted packet has a later media timestamp, with no sender sequence increment for suppressed intervals. Loss leaves a sequence gap once a later packet arrives. In the DTX intervals the receiver can use the decoder’s concealment to produce comfort noise. <Source id="recovery" /></p>
      <OpusLossLab />
    </AudioSection>

    <AudioSection id="practice" title="Predict the playout length and recovery path">
      <p>One Ogg page ends with a 255 lace. The next starts with laces <code>[0, 41]</code> and completes the first two audio packets, each with a 20 ms frame. It also has EOS, granule 1,752, and the header sets pre-skip to 312. How much PCM is presented? If the same two packets were sent over RTP and the first was lost, when could the second help?</p>
      <details className="audio-exercise"><summary>Reveal the interval and loss decision</summary>
        <p>The zero lace ends the 255-byte packet. Both packets end on the second page and span 1,920 ticks together. The EOS granule discards 168 at the end, pre-skip discards 312 at the start, and 1,440 samples per channel remain, exactly 30 ms. In RTP, the second packet can cover the loss if it carries FEC and arrives by the first packet’s playout deadline. Otherwise the receiver uses PLC. <Source id="granule" /> · <Source id="recovery" /></p>
      </details>
    </AudioSection>
  </div>
}
