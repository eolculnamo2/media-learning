import { Link } from 'react-router'
import { FixedUnitTrimLab, TrimConcatenationLab } from '../../components/audio/AudioTrimLabs'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioTimelineLabs.css'
import './AudioTrimChapter.css'

const apple = 'https://developer.apple.com/documentation/quicktime-file-format/'
const oggOpus = 'https://www.rfc-editor.org/rfc/rfc7845.html'
const isoBmff = 'https://hezhaojiang.github.io/slave/MP4/ISO-IEC-14496-12-Base-Format-2015.pdf'

export default function AudioTrimChapter() {
  return <>
    <AudioSection id="codec-delay" title="Find where the source begins in decoded output">
      <p>Why can a correctly decoded clip start late or run long? A decoder can return more PCM frames than the source contained. The player needs the half-open range of decoded frames that represent the intended clip, plus a mapping from that range to the playback clock.</p>
      <dl>
        <dt><strong>Lookahead and algorithmic delay</strong></dt>
        <dd>Lookahead is future input an encoder needs before coding the current region. Codec algorithmic delay comes from the amount of audio the algorithm must collect or retain, including applicable frame accumulation, lookahead, overlap and filtering. CPU time, network buffering and device buffering contribute separately to elapsed latency. <a href="https://www.rfc-editor.org/rfc/rfc6716.html#section-2.1.4">RFC 6716 §§2 and 2.1.4</a></dd>
        <dt><strong>Decoder delay and overlap</strong></dt>
        <dd>A decoder can need history before it can reconstruct the requested region correctly. In a lapped transform, adjacent inverse-transform windows contribute to the same PCM interval. Starting at an arbitrary packet can leave a missing contribution at the boundary. <Link to={audioChapterHref('digital-signal-processing', 'mdct')}>Inspect MDCT overlap-add</Link> · <a href={`${apple}background_aac_encoding`}>Apple QuickTime File Format, Appendix G</a></dd>
        <dt><strong>Priming, final padding and trim</strong></dt>
        <dd>Priming is the decoded lead that precedes the source. The encoder can also extend the final unit while draining its state. Final padding is the decoded tail after the source ends. Trim selects which PCM frames to present while allowing all needed packets to be decoded. A frame counts one time instant across all channels. <Link to={audioChapterHref('aac-deep-dive', 'overlap-and-trim')}>Trace AAC windows and access units</Link> · <a href={`${apple}background_aac_encoding`}>Apple QuickTime File Format, Appendix G</a></dd>
      </dl>
      <p>Encoder API names need context. libopus 1.5 reports total codec input-to-output delay through <code>OPUS_GET_LOOKAHEAD</code>. The returned sample count can time-align the beginning of decoded output. A container may then signal an additional leading crop. <a href="https://opus-codec.org/docs/opus_api-1.5/group__opus__encoderctls.html">libopus 1.5 encoder controls</a> · <a href={`${oggOpus}#section-4.2`}>RFC 7845 §4.2</a></p>
    </AudioSection>
    <AudioSection id="priming-padding-simulator" title="Trace PCM through whole coded units and trim">
      <p>For a fixed decoded unit size <var>F</var>, source length <var>N</var> and leading priming <var>P</var>, this model emits <code>ceil((P + N) / F)</code> units. If <var>D</var> is the decoded length, final padding is <code>D − (P + N)</code>. Decode enough units to reconstruct the join edges, keep <code>[P, P + N)</code>, and map its start to presentation frame 0. At an exact unit boundary, padding is zero. With an empty source the model retains zero frames and still counts any configured lead. Codec packet generation and sample values are outside this timing model.</p>
      <p>Apple’s AAC example uses 5,389 source frames, 2,112 priming frames and 1,024 frames per coded unit. At the lab’s 48 kHz rate, eight units decode to 8,192 frames. Keep <code>[2112, 7501)</code> and discard 691 tail frames. The 2,112-frame lead would shift the source onset by 44 ms if played from decoded index 0. <a href={`${apple}background_aac_encoding`}>Apple QuickTime File Format, Appendix G worked example</a></p>
      <FixedUnitTrimLab />
      <details><summary>Predict how much of the last Opus packet is presented</summary><p>The fixture has five packets of 960 frames at 48 kHz. Its end-of-stream granule is 3,912 and pre-skip is 312. The last packet decodes to <code>[3840, 4800)</code>. Keep its first 72 frames and discard 888, leaving 3,600 presented frames across the stream, or 75 ms. <Link to={audioChapterHref('opus-deep-dive', 'opus-granule-trim')}>Inspect Ogg granule positions and end trim</Link> · <a href={`${oggOpus}#section-4.4`}>RFC 7845 §4.4</a></p></details>
    </AudioSection>
    <AudioSection id="trim-signaling" title="Read trim and preroll from the container mapping">
      <ul>
        <li><strong>AAC in MP4 or QuickTime.</strong> An edit’s <code>media_time</code> locates the source start in media ticks and its <code>segment_duration</code> expresses the presented duration in movie ticks. Convert each with its own timescale. Apple’s explicit QuickTime scheme also uses <code>roll</code> sample groups for decode dependencies. The 2,112-frame value belongs to Apple’s historical convention. FFmpeg n9.1’s native AAC encoder sets initial padding to 1,024 frames. The repository M4A fixture has five nominal 1,024-frame units and an edited length of 3,840 frames at 48 kHz, leaving a 256-frame effective tail discard. <Link to={audioChapterHref('audio-inside-iso-bmff-and-mp4', 'mp4-timing-and-indexes')}>Follow the edit mapping</Link> · <a href={`${isoBmff}#page=57`}>ISO/IEC 14496-12:2015 §8.6.6</a> · <a href={`${apple}using_track_structures_to_represent_encode_delay_explictly`}>Apple’s explicit representation</a> · <a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavcodec/aacenc.c#L1737-L1740">FFmpeg n9.1 AAC encoder</a></li>
        <li><strong>Opus in Ogg.</strong> <code>OpusHead</code> pre-skip is the lead discard at stream startup, in 48 kHz samples per channel. The end-of-stream granule can end before the final packet’s decoded end. On a seek, the mapping recommends feeding at least 3,840 frames (80 ms) of earlier packets when available, then discarding preroll output before the target. This applies again at a new seek position. <a href={`${oggOpus}#section-4.2`}>RFC 7845 §§4.2–4.6</a></li>
        <li><strong>Opus in ISO BMFF.</strong> Xiph’s April 2016 mapping describes <code>dOps.PreSkip</code> as informational for whole-track playback. It assigns presentation trimming to the edit list, allows the last sample’s media duration to exclude padding, and uses <code>roll</code> groups for preroll. Interpret these fields in the mapping that produced the stream. Applying both Ogg-style pre-skip and the MP4 edit to the same decoded output can discard source PCM twice. <a href="https://opus-codec.org/docs/opus_in_isobmff.html">Xiph Opus in ISO BMFF, April 2016, §§4.3–4.4</a></li>
      </ul>
    </AudioSection>
    <AudioSection id="gapless-concatenation" title="Join independently encoded clips">
      <p>Gapless playback puts the last intended frame of A next to the first intended frame of B. This model independently encodes and decodes both clips at 48 kHz, with 1,024-frame units and 1,024 frames of priming each. It then appends the retained PCM. The join gap is A’s retained tail plus B’s retained lead. The overall extra count can also include A’s lead and B’s tail.</p>
      <TrimConcatenationLab />
      <details><summary>Predict the join gap after front trim only</summary><p>With the defaults, A has 2,500 source frames. Its last source frame ends at decoded boundary 3,524 and four units decode to 4,096, leaving 572 padding frames. Front trim removes B’s lead but leaves those 572 frames at the join, or 143/12 ms at 48 kHz. Full trim preserves 6,340 source frames and makes the join gap zero.</p></details>
      <p>When clips come from a continuous encode, overlap, prediction or filter state can cross the cut. Retain the required decode history or decode from an earlier point before presenting the cut. For independent encodes, initialize and drain each clip using its own configuration and trim mapping. Appending compressed packets alone can lose those boundaries. Even with a zero-frame gap, a discontinuity in level or waveform at the join can click. For streaming, track whether a boundary preserves decoder state or needs explicit setup and preroll. <Link to={audioChapterHref('audio-streaming-with-dash-and-hls', 'audio-representation-switch')}>Trace a representation switch</Link> · <a href={`${oggOpus}#section-7.2`}>RFC 7845 §7.2 on continuous chaining</a></p>
    </AudioSection>
  </>
}
