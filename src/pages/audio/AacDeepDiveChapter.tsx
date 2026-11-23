import { Link } from 'react-router'
import { AdtsFileInspector, AdtsInspector, AscInspector } from '../../components/audio/AacInspectors'
import { AacOverlapTrace } from '../../components/audio/AacOverlapTrace'
import { audioCodecSources } from '../../components/audio/audioCodecSources'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AacDeepDiveChapter.css'

const sources = {
  mpeg2: ['ISO/IEC 13818-7:2006, MPEG-2 AAC', 'https://www.iso.org/standard/43345.html'],
  aac: audioCodecSources.aac,
  codecString: ['RFC 6381 (2011), MIME codecs and profiles', 'https://www.rfc-editor.org/rfc/rfc6381.html#section-3.3'],
  eld: audioCodecSources.aacEldFamily,
  decoder: audioCodecSources.ffmpegAac,
  muxer: ['FFmpeg n8.0 ADTS muxer', 'https://github.com/FFmpeg/FFmpeg/blob/n8.0/libavformat/adtsenc.c'],
  fdk: ['Fraunhofer FDK AAC v2.0.3 ADTS decoder', 'https://github.com/mstorsjo/fdk-aac/blob/v2.0.3/libMpegTPDec/src/tpdec_adts.cpp'],
  latm: ['RFC 6416 (2011), §§6 and 7.4', 'https://www.rfc-editor.org/rfc/rfc6416.html#section-6'],
  mp4: ['ISO/IEC 14496-14:2020, MP4 file format', 'https://www.iso.org/standard/79110.html'],
  bmff: ['ISO/IEC 14496-12:2026, ISO BMFF', 'https://www.iso.org/standard/85596.html?browse=ics'],
  ts: ['ISO/IEC 13818-1:2025, MPEG-2 Systems', 'https://www.iso.org/standard/91403.html'],
  tsMuxer: ['FFmpeg n8.0 MPEG-TS muxer', 'https://github.com/FFmpeg/FFmpeg/blob/n8.0/libavformat/mpegtsenc.c'],
  priming: audioCodecSources.applePriming,
  historical: ['Apple QuickTime historical implicit delay', 'https://developer.apple.com/documentation/quicktime-file-format/historical_solution_implicit_encoder_delay'],
} as const

function Source({ id }: { id: keyof typeof sources }) {
  const [label, href] = sources[id]
  return <a href={href}>{label}</a>
}

const profiles = [
  ['AAC-LC', '2', '1,024 or 960', '21⅓ or 20 ms at a 48 kHz core', 'General Audio transform core'],
  ['HE-AAC v1', '5, LC core 2', '1,024 in the dual-rate example', '42⅔ ms at a 24 kHz core', 'SBR reconstructs upper-band content'],
  ['HE-AAC v2', '29, LC core 2', '1,024 in the dual-rate example', '42⅔ ms at a 24 kHz core', 'SBR plus Parametric Stereo reconstructs stereo from a mono core'],
  ['ER AAC-LD', '23', '512 or 480', '10⅔ or 10 ms at a 48 kHz core', 'Reduced-delay transform coding'],
  ['ER AAC-ELD', '39 (escaped)', '512 or 480 in these core modes', '10⅔ or 10 ms at a 48 kHz core', 'Low-delay filter bank and optional low-delay SBR'],
]

const framing = [
  ['Raw AAC access unit', 'Coded payload with a size supplied by its caller or mapping.', 'External ASC plus any applicable in-band extensions.', 'Caller supplies decode/presentation time or derives a span from configuration.'],
  ['ADTS', 'Sync and byte length per frame. A frame can carry one to four raw data blocks.', 'Repeated core header fields, with PCE or SBR/PS in-band when used.', 'Contiguous core intervals can be inferred under known config. No per-frame timestamp or gapless trim field.'],
  ['MP4 / M4A', 'An AAC sample typically stores a raw AU. Sample tables find its size and location in the media data.', 'The mp4a sample entry’s esds DecoderSpecificInfo supplies the ASC.', 'Sample durations and media timescale drive decode time. Edit timing can map media to presentation.'],
  ['Fragmented MP4', 'AUs are samples addressed by fragment runs. Defaults can come from the fragment or initialization.', 'The initialization track supplies the sample description and its ASC.', 'tfdt anchors fragment decode time, while resolved sample durations advance it. Movie presentation can apply edit timing.'],
  ['MPEG-TS', 'Demultiplex a PID, reassemble PES, then recover the ADTS or LATM/LOAS framing for the signaled stream type.', 'PMT identifies carriage. The inner transport supplies AAC configuration.', 'PES PTS uses the 90 kHz clock and can anchor multiple AUs. TS packet length and PES size answer different questions from AU duration.'],
  ['LATM / LOAS', 'LATM multiplexes payloads in AudioMuxElement. LOAS can wrap those elements with sync and a length.', 'StreamMuxConfig includes or references configuration for the stream/layer, depending on mux settings.', 'The outer mapping supplies timestamps when present. A mux element can represent several payloads or subframes.'],
]

export default function AacDeepDiveChapter() {
  return <article className="audio-chapter aac-chapter">
    <header className="audio-chapter-header">
      <h1>AAC Deep Dive</h1>
      <p>When a decoder receives an AAC packet, where does it get its configuration, how much PCM can it produce, and which part belongs on the presentation timeline?</p>
    </header>

    <AudioSection id="profiles" title="Derive duration from the AAC configuration">
      <p>MPEG-2 AAC defines Main, Low Complexity (LC), and Scalable Sampling Rate (SSR) profiles. MPEG-4 Audio incorporates the AAC coding family and defines Audio Object Types (AOTs) for configuring particular tools. A profile describes a set of capabilities. An AOT identifies a tool or coding configuration within the MPEG-4 Audio system. An <code>mp4a.40.2</code> codec string signals MPEG-4 Audio AOT 2, while AudioSpecificConfig supplies details such as rate and channel configuration. <Source id="mpeg2" /> · <Source id="aac" /> · <Source id="codecString" /></p>
      <div className="aac-table-scroll" role="region" aria-label="AAC profiles and core sample timing" tabIndex={0}>
        <table className="aac-table aac-comparison">
          <thead><tr><th scope="col">Configuration</th><th scope="col">AOT</th><th scope="col">Core samples per channel per AU</th><th scope="col">Example duration</th><th scope="col">Coding tools</th></tr></thead>
          <tbody>{profiles.map(([profile, ...values]) => <tr key={profile}>
            <th scope="row">{profile}</th>{values.map((value) => <td key={value}>{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p>The HE rows show explicit hierarchical signaling. An LC-compatible start to the ASC can instead declare extensions later in the config, and some streams signal extensions in-band. SBR can run at the core rate or produce a higher output rate. PS can change the output channel count without changing the AU’s duration. Look up both the profile and the configured clocks. <Source id="aac" /> · <Source id="latm" /> · <Source id="eld" /></p>
      <p>With a 24,000 Hz core and 48,000 Hz dual-rate SBR, one 1,024-frame core AU spans exactly <code>1024/24000 s</code>. The same interval at the output contains <code>2048/48000 s</code>, or about 42.667 ms. Dividing 1,024 by the output rate gives half the interval. In LC at 48,000 Hz the 960-frame variant spans <code>960/48000 s</code>, exactly 20 ms. The frame length flag’s meaning depends on the AOT. FFmpeg n8.0 has separate 960-frame LC paths and explicitly handles a limitation for 960-frame SBR. <Source id="decoder" /></p>
    </AudioSection>

    <AudioSection id="coded-tools" title="Read the structure inside an AAC access unit">
      <p>A typical LC access unit contains one raw data block. The block gathers coded elements for the same interval and ends with a syntax marker. Its bytes can also include ancillary data and extension payloads. A Single Channel Element (SCE) carries one coded channel, a Channel Pair Element (CPE) carries a pair and can share window information and stereo tools, and an LFE element identifies the low-frequency-effects channel. A Program Config Element (PCE) can describe the grouping and arrangement of elements when a predefined channel configuration is unavailable. Channel configuration 7 describes eight channels in the corresponding table. The numeric configuration is a layout code. <Source id="aac" /></p>
      <p>In the ordinary 1,024-sample LC mode a long MDCT uses a 2,048-sample window. A short sequence uses eight 256-sample windows, while transition windows bridge the long and short sequences. The 960 mode analogues use 1,920 or eight 240-sample windows. The narrower time support of short windows reduces pre-echo risk near transients. Temporal Noise Shaping (TNS) filters along the spectral sequence to control the time distribution of quantization noise. The decoder reads TNS side information, scale factors that control quantization across spectral bands, and Huffman codebooks for scale-factor differences and coded spectral values. The matching inverse filter bank uses prior overlap state. <Source id="aac" /> · <Source id="decoder" /></p>
      <p>Follow the <Link to={audioChapterHref('digital-signal-processing', 'mdct')}>MDCT reconstruction</Link> or compare the generic <Link to={audioChapterHref('audio-compression-fundamentals', 'block-trace')}>compression block trace</Link>.</p>
    </AudioSection>

    <AudioSection id="audio-specific-config" title="Inspect AudioSpecificConfig">
      <p>Read the fields MSB first. A 5-bit value of 31 extends the AOT with six more bits and adds 32. A frequency index of 15 adds an explicit 24-bit frequency. In General Audio syntax the frame length flag precedes an optional core coder dependency and extension fields. The declared core coder delay there describes a dependency, so use the packaging’s presentation metadata to recover gapless trim. Read the bit fields with the corresponding AOT-specific syntax. <Source id="aac" /> · <Source id="decoder" /></p>
      <AscInspector />
    </AudioSection>

    <AudioSection id="adts-header" title="Inspect an ADTS header">
      <p>The 7-byte base header declares sync, MPEG version, layer, profile, rate, channel configuration, total frame size, buffer fullness and the number of raw data blocks minus one. MPEG-4 ADTS maps its two profile bits to AOTs 1–4. MPEG-2 interprets the bits as profile codes and reserves code 3. A protected single-block frame adds a 16-bit CRC after the base header. A protected multi-block frame adds block positions and a header CRC, then a CRC after each raw block. A CRC word’s presence gives no evidence of integrity until the checksum is verified. <Source id="mpeg2" /> · <Source id="aac" /> (Annex 1.A) · <Source id="fdk" /></p>
      <AdtsInspector />
    </AudioSection>

    <AudioSection id="framing" title="Locate frame boundaries and clocks across transports">
      <p>Choose the framing from how the bytes arrive. In FFmpeg n8.0, ADTS muxing derives the header from AAC configuration, with explicit checks on AOT, frequency escape and frame length mode. Its MPEG-TS muxer can signal ADTS or LATM. These are implementation examples. <Source id="muxer" /> · <Source id="tsMuxer" /></p>
      <div className="aac-table-scroll" role="region" aria-label="AAC framing and timing by carriage" tabIndex={0}>
        <table className="aac-table aac-comparison">
          <thead><tr><th scope="col">Carriage</th><th scope="col">Boundary</th><th scope="col">Decoder configuration</th><th scope="col">Timing</th></tr></thead>
          <tbody>{framing.map(([format, ...values]) => <tr key={format}>
            <th scope="row">{format}</th>{values.map((value) => <td key={value}>{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p><Source id="aac" /> · <Source id="mp4" /> · <Source id="bmff" /> · <Source id="ts" /> · <Source id="latm" /></p>
      <p>Follow the MP4 <Link to="/boxes">box tree</Link>, <Link to="/samples">sample tables</Link>, and <Link to="/dash-fragments">DASH fragment timing</Link> to see how the sample description, byte range and time get resolved together.</p>
    </AudioSection>

    <AudioSection id="overlap-and-trim" title="Follow overlap, decoded output, and presentation trim">
      <p>Codec startup needs earlier input or decoder state before PCM reaches the intended presentation interval. The encoder may also extend the tail to a whole coded interval. Priming and padding are expressed here in PCM sample frames at 48 kHz. The scenario uses the clip length and trim observed in the FFmpeg n9.1 fixture. The window drawing is a long-window teaching model. Its alignment and shapes illustrate overlap, with no measurement of the encoder’s internal decisions. <Source id="priming" /></p>
      <AacOverlapTrace />
      <p>QuickTime historically assumed 2,112 priming samples in one of its approaches. The actual front trim can vary by encoder and track. AAC header fields alone cannot recover the intended duration after a remux drops the presentation metadata. <Source id="historical" /></p>
    </AudioSection>

    <AudioSection id="local-adts" title="Inspect an ADTS file locally">
      <p>The browser reads header slices starting at byte zero and follows declared frame lengths. Each operation reads at most 15 bytes and the scan stops at 128 frames, 512 KiB of file span, or the first framing error. The total request budget is 1,920 bytes. A complete boundary scan means the header chain reached the end of the file. Payload decoding, checksums, leading ID3 tags, and resynchronization are outside this scanner’s scope. File bytes stay on this device.</p>
      <AdtsFileInspector />
    </AudioSection>

    <AudioSection id="practice" title="Predict what a stream copy preserves">
      <p>A 48 kHz stereo AAC-LC MP4 presents 2,400 sample frames. Its four raw AUs each yield 1,024 sample frames, and the track signals 1,024 samples of priming. Predict the tail padding and the span you would count from a four-frame, one-block-per-frame ADTS remux.</p>
      <details className="audio-exercise"><summary>Reveal the sample counts</summary>
        <p>The decoder emits 4,096 sample frames. After 1,024 priming frames and 2,400 presented frames, 672 remain as padding. The remux describes all four coded intervals, a span of <code>4096/48000 s</code> or about 85.333 ms. Correct trim reduces that to exactly 50 ms. The duration calculation counts simultaneous frames, so doubling the count for stereo would double the result incorrectly.</p>
      </details>
    </AudioSection>
  </article>
}
