import { Link } from 'react-router'
import { AudioContainerAnatomy } from '../../components/audio/AudioContainerAnatomy'
import { OggPacketExplorer } from '../../components/audio/OggPacketExplorer'
import { WaveInspector } from '../../components/audio/WaveInspector'
import { rf64Source, riffSource, waveExtensibleSource } from '../../components/audio/containerAnatomyModel'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioContainersChapter.css'
import './OpusDeepDiveChapter.css'

export default function AudioContainersChapter() {
  return <>
    <AudioSection id="format-identities" title="What do the labels on an audio stream identify?">
      <p>When a file opens at the wrong time or the decoder rejects it, find which layer owns the failing field. Sample formats define numerical representations such as signed 16-bit PCM. Codec bitstreams define how to recover audio from coded fields. Framing identifies where units start and end. Containers can add track selection, configuration, timestamps and byte indexes. The same codec payload can appear in several framing and container mappings.</p>
      <dl className="audio-container-identities">
        <div><dt>File extension</dt><dd><code>.m4a</code> is a naming convention for an audio-oriented MP4 file. Inspect its bytes for the actual structure.</dd></div>
        <div><dt>Container format</dt><dd>An ISO BMFF file carries box headers, track metadata and sample data. Check its brands and sample descriptions.</dd></div>
        <div><dt>MIME media type</dt><dd><code>audio/mp4</code> labels the representation in HTTP or an API. A media type can cover several codecs.</dd></div>
        <div><dt>Codec string</dt><dd><code>mp4a.40.2</code> identifies MPEG-4 AAC-LC in this namespace. The decoder still needs its actual stream configuration.</dd></div>
        <div><dt>Transport</dt><dd>HTTP can deliver complete files or segments. MPEG-TS can multiplex elementary streams into transport packets carried over a network or stored in a file.</dd></div>
        <div><dt>Manifest</dt><dd>An HLS playlist or DASH MPD references media or byte ranges and signals rendition and timing information. The referenced media holds the audio payload.</dd></div>
      </dl>
      <p>A mismatch can occur even when the expected codec is present. A decoder entry point expecting raw AAC access units would first need ADTS framing removed. A container parser expecting boxes would have a different job even though both inputs could carry AAC-LC. <a href="https://www.rfc-editor.org/rfc/rfc6381.html#section-3">RFC 6381 §3</a> · <a href="https://www.rfc-editor.org/rfc/rfc8216.html#section-3">RFC 8216 §§3–4</a></p>
    </AudioSection>

    <AudioSection id="format-anatomy" title="Locate headers, timing, payload and seek data">
      <p>Choose a format and a byte region. The diagram shows half-open ranges in a modeled example, with length proportional to bytes. The highlighted region gives the fields to read there. Use the timing and seek rows to see where those answers come from when they live outside the displayed bytes.</p>
      <AudioContainerAnatomy />
      <p><Link to={audioChapterHref('audio-inside-iso-bmff-and-mp4', 'sample-table-explorer')}>Reconstruct MP4 audio samples and their timestamps from the sample tables</Link>.</p>
      <p>Trace the <Link to={audioChapterHref('samples-frames-packets-and-buffers', 'unit-hierarchy')}>unit hierarchy</Link>, inspect the <Link to={audioChapterHref('aac-deep-dive', 'adts-header')}>ADTS bit fields</Link> or <Link to={audioChapterHref('lossless-audio-compression', 'integrity')}>native FLAC integrity fields</Link>, and follow the app’s <Link to="/boxes">MP4 box tree</Link>, <Link to="/samples">sample mapping</Link> and <Link to="/dash-fragments">fragment mapping</Link>.</p>
    </AudioSection>

    <AudioSection id="wave-structure" title="Read a WAVE form and its sample geometry">
      <p>RIFF begins with a chunk ID and a little-endian 32-bit size. The form’s content starts with <code>WAVE</code>. Each child has a four-byte ID and a four-byte payload size. For a child at byte <var>p</var> with declared size <var>s</var>, the payload is [<var>p</var> + 8, <var>p</var> + 8 + <var>s</var>) and the next header is at <var>p</var> + 8 + <var>s</var> + (<var>s</var> mod 2). The pad belongs to alignment outside the child’s declared payload. Jump by this rule even across unfamiliar chunks. <a href={riffSource[1]}>{riffSource[0]}</a></p>
      <p><code>fmt </code> supplies the encoding tag and format fields. For uncompressed byte-aligned audio, block alignment is bytes per interleaved sample frame and average byte rate is sample rate × block alignment. <code>data</code> contains those frames. A <code>fact</code> chunk can hold a decoded sample length for non-PCM mappings. Treat that value as declared metadata. For fixed-width PCM or float, verify the count separately from data length ÷ block alignment. A compressed block can represent a different number of decoded sample frames. <a href={riffSource[1]}>{riffSource[0]}</a> · <a href="https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.2088-1-201910-S!!PDF-E.pdf#page=25">ITU-R BS.2088-1 (2019), Annex 2</a></p>
      <p><code>WAVE_FORMAT_EXTENSIBLE</code> uses a SubFormat GUID to identify the encoding. It separates PCM precision from container width. With 20 valid bits in a 24-bit container, the valid bits occupy the most significant positions and the four low bits are padding. A nonzero channel mask assigns channels to speakers in increasing set-bit order. For example, <code>0x00000003</code> gives front left then front right. A zero mask leaves positions unspecified. <a href={waveExtensibleSource[1]}>{waveExtensibleSource[0]}</a></p>
      <p>RF64 uses the <code>RF64</code> ID and a first child of <code>ds64</code>. The 64-bit <code>riffSize</code> replaces the root size sentinel <code>0xffffffff</code>. The <code>dataSize</code> and <code>sampleCount</code> fields supply sizes where the 32-bit data or fact field uses that sentinel. A 32-bit table length precedes optional FourCC and uint64 entries for other large chunks. An RF64 reader must keep those quantities exact even when it skips large extents. <a href={rf64Source[1]}>{rf64Source[0]}</a></p>
    </AudioSection>

    <AudioSection id="local-wav" title="Inspect RIFF/WAV and RF64 locally">
      <p>The scanner accepts little-endian RIFF/WAVE and RF64/WAVE with one top-level <code>fmt </code> followed by one top-level <code>data</code>. It handles integer PCM up to 32 bits, 32- and 64-bit IEEE float, and extensible PCM and IEEE float GUIDs. RIFX, BW64, compressed encodings and nested <code>LIST/wavl</code> return unsupported results. A mask with unknown speaker positions is displayed with a discrepancy.</p>
      <p>Files stay in this browser. The scan checks metadata, sample geometry and chunk and pad bounds. It skips sample payloads, pad contents and the bodies of unrecognized chunks. The limits are 40 B per read, 2 KiB requested in total, 128 chunks, 32 <code>ds64</code> table entries and a 16 GiB metadata read boundary. A large final payload can be skipped using its exact size.</p>
      <WaveInspector />
    </AudioSection>

    <AudioSection id="local-ogg-opus" title="Inspect Ogg pages and Opus packets locally">
      <p>A page contains a fixed 27-byte header, a lacing table and a body. Each lace covers up to 255 body bytes. A value below 255 terminates a packet, including a zero when the final 255-byte segment fills exactly. A page that begins with a continuing packet signals it in its header flags. Sequence numbers are local to the stream serial. <a href="https://www.rfc-editor.org/rfc/rfc3533.html#section-6">RFC 3533 §6</a></p>
      <p>The inspector checks page bounds, serial continuity, sequence steps, packet continuation and each page CRC before using its body for reconstruction. It computes CRC with the transmitted checksum field treated as zero. Opus inspection parses the two header packets and supported audio packet framing to derive duration and reconcile page granules in 48 kHz ticks. Granule −1 denotes a page with no packet ending in the Opus mapping. CRC checks cover the encoded page bytes. The inspector reads framing and metadata without decoding the audio. <a href="https://www.rfc-editor.org/rfc/rfc3533.html#section-6">RFC 3533 §6</a> · <a href="https://www.rfc-editor.org/rfc/rfc7845.html#section-4">RFC 7845 §§4–5</a></p>
      <p>Files stay in this browser. The scan follows one contiguous Ogg v0 logical stream from byte zero with a 512 KiB, 128-page and 1,024-packet cap. Audio packet framing is supported for Opus mapping families 0, 1 and 255. Multiplexing, chaining, sync recovery after corruption and other mapping families are outside scope. The result identifies the stopping condition and any inspected prefix. The <Link to={audioChapterHref('opus-deep-dive', 'opus-granule-trim')}>Opus trim lab</Link> works through pre-skip, seek preroll and end trim.</p>
      <OggPacketExplorer />
    </AudioSection>

    <AudioSection id="practice" title="Predict the next chunk and sample offset">
      <p>Use the synthetic WAV. The <code>JUNK</code> header starts at byte 36 and declares 3 B. Predict the start of <code>data</code>, the byte range of stereo frame 4 counting from zero, and the duration of the whole six-frame payload. Check the chunk ranges before opening the answer.</p>
      <details className="audio-exercise">
        <summary>Reveal the byte ranges and timing</summary>
        <p>The JUNK payload is [44, 47), with one pad byte at [47, 48). The data header starts at byte 48 and its payload starts at byte 56. Frame 4 occupies [72, 76) using the 4 B stride. The 24 B of PCM represent 6 frames, so duration is 6 / 48,000 s = 125 µs. Treating the pad as data would make the next chunk begin one byte too early.</p>
      </details>
    </AudioSection>
  </>
}
