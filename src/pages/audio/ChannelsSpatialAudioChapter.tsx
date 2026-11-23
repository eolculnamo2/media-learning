import { Link } from 'react-router'
import { ChannelCompatibilityExplorer } from '../../components/audio/ChannelCompatibilityExplorer'
import { ChannelMixingMatrix } from '../../components/audio/ChannelMixingMatrix'
import { SpeakerChannelExplorer } from '../../components/audio/SpeakerChannelExplorer'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './ChannelsSpatialAudioChapter.css'

const webAudio = 'https://www.w3.org/TR/2021/REC-webaudio-20210617/'
const opusMapping = 'https://www.rfc-editor.org/rfc/rfc7845.html#section-5.1.1'
const waveLayout = 'https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ksmedia/ns-ksmedia-waveformatextensible'
const surround = 'https://www.itu.int/rec/R-REC-BS.775-4-202212-I/en'

export default function ChannelsSpatialAudioChapter() {
  return (
    <>
      <AudioSection id="channel-layouts" title="What does each channel carry?">
        <p>Two values per sample frame tell you how much PCM to read. With stereo, the two values feed a left-right presentation. With dual mono, the two channels can carry independent programs, such as two languages. Summing those channels would make both languages play together. A multichannel production track may also carry stems or microphone feeds with identities unrelated to speaker positions. Carry these identities alongside the PCM and resolve them before mixing or routing. <a href="https://ffmpeg.org/doxygen/8.0/structAVChannelLayout.html">FFmpeg 8.0 AVChannelLayout</a></p>
        <p>A 5.1 speaker bed has five main channels and a low-frequency effects channel, <abbr title="Low-frequency effects">LFE</abbr>. An ordinary 7.1 bed adds another surround pair. A layout identifies positions and an order assigns them to slots. For example, 5.1 back and 5.1 side in WAVE both carry six values per frame, but use different pairs of speaker flags. The <code>WAVEFORMATEXTENSIBLE</code> mask assigns successive PCM slots in increasing set-bit order. Mask <code>0x3F</code> means FL, FR, FC, LFE, BL, BR. Mask <code>0x60F</code> replaces the back pair with SL and SR. An unspecified mask leaves the speaker identities unspecified. <a href={waveLayout}>Microsoft WAVEFORMATEXTENSIBLE</a> · <a href="https://learn.microsoft.com/en-us/windows-hardware/drivers/audio/channel-mask">Microsoft channel masks</a></p>
        <p>Ogg Opus mapping family 1 assigns speaker semantics by channel count. Its 5.1 slot order is FL, FC, FR, BL, BR, LFE. Its mapping table is a separate step that selects which coded stream output fills each slot. For example, one coupled stereo stream plus four mono streams gives six decoded channel signals. Mapping the stereo stream’s left and right to slots 0 and 2 puts them at FL and FR. The coupled-stream count describes coded stream structure. <a href={opusMapping}>RFC 7845 §5.1.1 (2016)</a></p>
      </AudioSection>

      <AudioSection id="speaker-memory" title="Trace a PCM slot to a speaker">
        <p>Reorder the PCM when its labeled slot order differs from what the destination expects. From Ogg Opus 5.1 family 1 into WAVE 5.1 back, the WAVE slots select source indices [0, 2, 1, 5, 3, 4]. For frame 1 of packed 16-bit PCM with six channels, the tagged center word begins at (1 × 6 + 1) × 2 B = 14 B in source order. It begins at byte 16 after the reorder. Labeling those same source bytes with the WAVE mask would swap the center and right feeds and misroute LFE. The <Link to={audioChapterHref('samples-frames-packets-and-buffers', 'pcm-memory')}>PCM memory inspector</Link> expands the address arithmetic to padding and separate allocations. <a href={waveLayout}>Microsoft WAVEFORMATEXTENSIBLE</a> · <a href={opusMapping}>RFC 7845 §5.1.1 (2016)</a></p>
        <p>This monitor models three signed 16-bit sample frames with tagged words. Select a source and assign it to a speaker to exchange assignments with that speaker’s previous source. Moving a source changes its byte slot while it continues to route to its assigned speaker. Choose Ogg Opus 5.1 and target WAVE 5.1 back to inspect the required permutation. Then match the target order and check where the center word moves.</p>
        <SpeakerChannelExplorer />
      </AudioSection>

      <AudioSection id="mixing-matrix" title="Mix channels and budget headroom">
        <p>A reorder takes one input per output. To combine channels, use one coefficient per input for each output row. For sample frame vector <var>x</var>, matrix <var>M</var> and master gain <var>g</var>, output <var>y</var><sub>j</sub> = <var>g</var> × Σ<sub>i</sub> <var>M</var><sub>ji</sub><var>x</var><sub>i</sub>. With |<var>x</var><sub>i</sub>| ≤ 1, each output’s greatest possible absolute sample value is <var>g</var> × Σ<sub>i</sub> |<var>M</var><sub>ji</sub>|. The lab reports headroom as −20 log<sub>10</sub> of the measured sample magnitude or the worst-case bound, relative to full scale 1. Negative headroom means the value exceeds that reference. The limiter here is a hard clamp at ±1, with no signal lookahead or PCM rounding. <Link to={audioChapterHref('audio-mathematics', 'signal-level')}>Peak, RMS and dBFS</Link></p>
        <p>The stereo and 5.1 presets use Web Audio’s speaker downmix coefficients when LFE is dropped. With the 5.1 preset, unity gain, and all inputs at +1, the left output is 1 + 1/√2 + 1/√2 = 2.414 in full-scale units. The hard clamp yields 1. The row needs about 7.66 dB of attenuation to accommodate any allowed input frame. The 7.1 preset uses an illustrative half-weight for each same-side surround channel. Including LFE adds a user-editable contribution. Ogg Opus describes a different example downmix, so choose a matrix for the relevant mapping and delivery policy. <a href={`${webAudio}#down-mix`}>Web Audio 2021 Recommendation §4.5</a> · <a href={`${opusMapping}.5`}>RFC 7845 §5.1.1.5 (2016)</a></p>
        <ChannelMixingMatrix />
        <p className="audio-spatial-after-lab">LFE carries extra low-frequency effects. Bass management can also redirect low frequencies from the main channels to a subwoofer. With the LFE column dropped, low frequencies already carried by the mains still contribute. A subwoofer in the playback system can therefore receive signal from a stereo downmix even when the original effects channel was omitted. <a href={surround}>ITU-R BS.775-4 (2022), Annex 7</a></p>
        <p><strong>Mid-side and correlation.</strong> A reversible convention is <var>M</var> = (<var>L</var> + <var>R</var>)/2 and <var>S</var> = (<var>L</var> − <var>R</var>)/2, with <var>L</var> = <var>M</var> + <var>S</var> and <var>R</var> = <var>M</var> − <var>S</var>. Over a finite interval with nonzero signal variance, subtract each channel’s mean and take the dot product divided by the product of their norms to get correlation in [−1, +1]. For equal-RMS, zero-mean inputs with correlation ρ, the mid’s RMS is the input RMS × √((1 + ρ)/2). Opposite-polarity copies go silent in the mono sum. Uncorrelated signals of equal RMS yield a mono RMS about 3.01 dB below either channel. Stereo codecs can exploit relationships between channels through coupling. Opus SILK, for example, can predict part of the side signal from the mid. The decoder reconstructs L/R, leaving speaker routing to later stages. <a href="https://www.rfc-editor.org/rfc/rfc6716.html#section-5.2.2">RFC 6716 §5.2.2 (2012)</a></p>
      </AudioSection>

      <AudioSection id="spatial-formats" title="Speaker beds, objects, sound fields, and ears">
        <dl className="audio-math">
          <div><dt>Channel-based bed</dt><dd>Each signal has a predefined speaker role. Route matching labels directly or use a matrix to fit a smaller playback layout. <a href={surround}>ITU-R BS.775-4 (2022)</a></dd></div>
          <div><dt>Object-based audio</dt><dd>A renderer uses audio signals and metadata, such as time-varying position, to derive feeds for the selected speakers or headphones. Object count describes the scene’s contents and can differ from rendered channel count. <a href="https://www.itu.int/rec/R-REC-BS.2076-3-202502-I/en">ITU-R BS.2076-3 ADM (2025), Objects type</a></dd></div>
          <div><dt>Ambisonics</dt><dd>Channel values represent spherical-harmonic components of a sound field. First-order full-sphere audio uses four components. Playback requires a renderer and the correct component order and normalization. Ogg Opus family 2 uses ACN order and SN3D normalization. <a href="https://www.rfc-editor.org/rfc/rfc8486.html#section-3.1">RFC 8486 §3.1 (2018)</a></dd></div>
          <div><dt>Binaural</dt><dd>Two ear signals carry spatial cues. A binaural renderer can convolve source signals with the head-related impulse response for each direction and ear. A conventional stereo downmix can also use two channels, with different signal content. <a href={`${webAudio}#PannerNode`}>Web Audio 2021 Recommendation, panning algorithms</a></dd></div>
        </dl>
      </AudioSection>

      <AudioSection id="compatibility" title="Locate where surround is lost">
        <p>Separate what the file preserves, what the decoder exposes, and what reaches the listener. A browser may accept a codec string and decode the stream while the configured output path still downmixes to two feeds. A WebCodecs <code>AudioData</code> exposes a channel count, so a custom path should keep the layout information from the demuxer or binding alongside it. Web Audio’s destination exposes a maximum channel count, which describes that graph’s destination. A physical channel-identification test can verify what is actually routed. <Link to="/webcodecs#capabilities">Browser capability probes</Link> · <a href="https://www.w3.org/TR/2026/WD-webcodecs-20261119/#audiodata-interface">WebCodecs Working Draft, 19 November 2026</a> · <a href={`${webAudio}#AudioDestinationNode`}>Web Audio 2021 Recommendation §1.10</a> · <a href="https://learn.microsoft.com/en-us/windows/win32/coreaudio/device-formats">Microsoft WASAPI device formats</a></p>
        <p>The explorer models an app that negotiates a PCM endpoint, then applies the selected renderer or downmix. Each result follows from the chosen assumptions. Inspect the stage to see what you would need to verify on an actual playback system. <a href="https://www.w3.org/TR/webcodecs-aac-codec-registration/">AAC WebCodecs registration draft, 24 September 2026</a> · <a href="https://ffmpeg.org/doxygen/8.0/movenc_8c_source.html#l00750">FFmpeg 8.0 MP4 elementary stream descriptor</a> · <a href={opusMapping}>Ogg Opus mapping, RFC 7845 (2016)</a> · <a href="https://www.w3.org/TR/2026/WD-media-capabilities-20261109/">Media Capabilities Working Draft, 9 November 2026</a></p>
        <ChannelCompatibilityExplorer />
      </AudioSection>

      <AudioSection id="practice" title="Predict what survives stereo playback">
        <p>An Ogg Opus 5.1 family 1 asset decodes to one test frame [0, 0.8, 0, 0, 0, 1] in full-scale units. The stereo stage uses the lab’s default 5.1 matrix, with unity gain and LFE dropped. Predict which two source signals are nonzero, which indices put them into WAVE order, and what each stereo sample should be. Then predict how the result changes if you attach a stereo endpoint while the app is still configured for 5.1.</p>
        <details className="audio-exercise">
          <summary>Reveal the channel mapping and stereo result</summary>
          <p>Source slot 1 is center. It moves to WAVE slot 2 and contributes 0.8/√2 ≈ 0.566 to each stereo output. Source slot 5 is LFE. It moves to WAVE slot 3 and contributes zero. The requested 5.1 output and the negotiated endpoint are separate. With the explorer’s modeled stereo fallback the app applies the downmix and both outputs are 0.566. An implementation that cannot negotiate or convert the endpoint may stop at device setup instead. Inspect the negotiated format and confirm with channel-identification signals.</p>
        </details>
      </AudioSection>
    </>
  )
}
