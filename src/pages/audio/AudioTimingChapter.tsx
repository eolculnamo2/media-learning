import { Link } from 'react-router'
import { AudioTimeCalculator, TimestampAccumulationLab } from '../../components/audio/AudioTimingLabs'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioTimelineLabs.css'
import './DigitalSignalProcessingChapter.css'

const isoBmff = 'https://hezhaojiang.github.io/slave/MP4/ISO-IEC-14496-12-Base-Format-2015.pdf'

export default function AudioTimingChapter() {
  return <>
    <AudioSection id="timestamp-domains" title="Identify the clock, origin and kind of every timestamp">
      <p>What would a timestamp of 48,000 tell a demuxer? At a 48,000 Hz PCM rate it identifies the instant one nominal second after frame zero. At a 90 kHz media clock the same count is 8/15 second after that clock’s own origin. An audio sample index counts PCM frames across all channels. A media timescale counts ticks per second. A time base gives seconds per tick and can have a numerator other than one, such as 1001/30000 seconds per video frame. <Link to={audioChapterHref('audio-mathematics', 'time-base')}>Work through exact time bases</Link> · <a href={`${isoBmff}#page=27`}>ISO/IEC 14496-12:2015 §§8.2–8.4</a></p>
      <p>DTS schedules decode order. PTS places decoded media on its composition timeline. For ISO BMFF, PTS equals DTS plus the composition offset. A decode duration advances DTS for the next packet. A packet’s displayed span can be clipped or shifted by a presentation edit, and the intended audio duration can exclude priming and end padding. For example, 1,024 decoded PCM frames at 48,000 Hz span 64/3000 s. A packet can have that decode duration and still contribute only 512 frames to the presented interval after a trim. <Link to={audioChapterHref('fragmented-mp4-and-cmaf-audio', 'fragment-timeline')}>Inspect fragment DTS and PTS</Link> · <a href={`${isoBmff}#page=56`}>ISO/IEC 14496-12:2015 §§8.6–8.8</a></p>
      <p>Use the media clock for <code>mdhd</code> and <code>stts</code> or fragment decode times. <code>tkhd</code> records the edited track duration in movie ticks. <code>mvhd</code> records the movie timescale and whole presentation duration. An edit can map media PTS <var>M</var> to movie position <var>T</var>, so elapsed presentation time is <var>T</var> in movie seconds plus the rescaled media difference from <var>M</var>. An empty edit reserves movie time before media begins. Negative relative positions can represent pre-origin media, signed composition offsets, or preroll. The field version and the particular API determine how negatives are serialized or interpreted. <Link to={audioChapterHref('audio-inside-iso-bmff-and-mp4', 'mp4-timing-and-indexes')}>Follow the MP4 edit mapping</Link> · <a href={`${isoBmff}#page=57`}>ISO/IEC 14496-12:2015 §§8.6.5–8.6.6</a></p>
    </AudioSection>
    <AudioSection id="rational-calculator" title="Convert positions with exact rational arithmetic">
      <p>Convert the source count to seconds using its exact time base, then divide by the destination base. Apply rounding once when the target API needs an integer. Error here means rounded position minus exact position. FFmpeg n9.1’s <code>av_rescale_q</code> uses nearest with ties away from zero. The calculator also exposes floor, ceiling and ties-to-even for comparison. <a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavutil/mathematics.h">FFmpeg n9.1 libavutil rounding</a></p>
      <AudioTimeCalculator />
      <details><summary>Predict −1,024 PCM frames in 90 kHz ticks</summary><p>At 48 kHz, the exact count is −1,024 × 90,000 / 48,000 = −1,920 ticks. All rounding policies preserve this exact integer. The same position is −64/3 ms, so rounding to whole milliseconds changes it.</p></details>
    </AudioSection>
    <AudioSection id="timestamp-accumulation" title="Compare rounding strategies over seconds and days">
      <p>At 48 kHz a 1,024-frame step is 64,000/3 µs. Rounding each step to 21,333 µs loses 1/3 µs per step, which yields −56.25 ms over a nominal hour. An integer timestamp computed from total samples incurs one rounding error at each observation. Carrying a fractional remainder preserves the same exact cumulative position and gives the same result under the same final policy. The rational path preserves the fraction to the next mapping. FFmpeg’s <code>av_rescale_delta</code> and <code>av_add_stable</code> are implementation examples for preserving the cadence of repeated conversions. <a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavutil/mathematics.h">FFmpeg n9.1 libavutil timestamp helpers</a></p>
      <TimestampAccumulationLab />
      <p>These trends assume ideal hardware at the declared rate. Oscillator drift changes the number of physical samples produced per elapsed reference second even with exact arithmetic. For example, +50 ppm accumulates +180 ms of clock lead after an hour. <a href="https://www.rfc-editor.org/rfc/rfc3550.html#section-6.4.1">RFC 3550 §6.4.1 clock mappings</a></p>
    </AudioSection>
  </>
}
