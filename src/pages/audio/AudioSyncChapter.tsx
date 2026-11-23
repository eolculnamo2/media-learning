import { Link } from 'react-router'
import { AudioVideoGridLab, IndependentClockLab, PlaybackSchedulerLab } from '../../components/audio/AudioSyncLabs'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioTimelineLabs.css'
import './DigitalSignalProcessingChapter.css'

export default function AudioSyncChapter() {
  return <>
    <AudioSection id="clock-domains" title="Map capture, media and device clocks">
      <p>How can a player tell which picture belongs with the audio currently reaching the speaker? A sample clock counts PCM frames, and a capture clock timestamps acquisition. A media clock labels packet and frame presentation positions. A device clock advances as hardware presents samples. A monotonic system clock measures elapsed time between observed events, while a wall clock relates those events to a civil-time epoch and can be adjusted. For lip sync, first map both media origins to the same presentation timeline, then map that timeline to actual output deadlines. <a href="https://www.w3.org/TR/2026/WD-hr-time-3-20260901/#clocks">W3C High Resolution Time Level 3, September 2026 §3</a></p>
      <p>One anchor pair estimates a clock offset. Two or more spaced observations also estimate clock slope, the change in offset per elapsed reference second. RTP sender reports pair RTP timestamps with NTP timestamps so receivers can relate separately clocked audio and video to a common reference. Web Audio exposes an analogous output mapping locally with the context and performance timestamps returned by <code>getOutputTimestamp()</code>. <a href="https://www.rfc-editor.org/rfc/rfc3550.html#section-6.4.1">RFC 3550 §6.4.1, July 2003</a> · <a href="https://www.w3.org/TR/2026/WD-webaudio-1.1-20260922/#dom-audiocontext-getoutputtimestamp">W3C Web Audio API 1.1, September 2026</a></p>
      <p>Choose a master that reflects the actual output constraint. With audio as master, derive video deadlines from the measured audio playhead and account for display submission and scanout latency. With an external master, gently correct the audio rate or use asynchronous resampling and manage buffer occupancy. Playback speed changes the intended timeline slope. Drift correction compensates a mismatch in physical cadence. A persistent A/V offset calls for an anchor or latency correction. <Link to={audioChapterHref('audio-timing-and-timestamps', 'timestamp-accumulation')}>Compare numeric timestamp errors</Link> · <Link to="/webcodecs">Inspect the browser sync examples</Link></p>
    </AudioSection>
    <AudioSection id="audio-video-boundaries" title="Find shared boundaries on audio and video grids">
      <p>Audio unit <var>n</var> starts at its origin plus <var>n</var> times the unit period. Video frame <var>m</var> follows the same rule on its own grid. Express both origins and periods as integral counts on a common rational grid. A shared boundary requires the origin difference to be divisible by the greatest common divisor of the two periods in grid ticks. When a solution exists, the least common multiple sets the recurrence. The lab reports the first solution at or after both origins.</p>
      <AudioVideoGridLab />
      <details><summary>Predict the first nonzero coincidence at 48 kHz, 1,024 frames and 30 fps</summary><p>The audio period is 8/375 s and the video period is 1/30 s. With both origins at zero, 25 AAC units and 16 video frames both span 8/15 s. Moving one origin by 1 µs puts the grids into different residue classes and eliminates exact coincidences. A playback scheduler can still synchronize approximately by mapping presentation deadlines.</p></details>
    </AudioSection>
    <AudioSection id="audio-playback-scheduler" title="Schedule PCM consumption and video deadlines">
      <p>Packet jitter is variation in arrival time. A startup buffer trades latency for tolerance of late arrivals. Decode has its own queue and readiness time, and the device advances on a periodic deadline even when a full buffer is unavailable. The display looks for the latest due frame that has finished decoding. If the last picture is still the latest eligible frame, repeat it. If a newer ready frame supersedes earlier frames, skip those frames. A frame arriving exactly at a modeled deadline is eligible.</p>
      <PlaybackSchedulerLab />
      <p>This model uses the audio device as master, a fixed modeled output delay, one serial audio decode job, and video display decisions at callback boundaries. Its late-audio policy advances the timeline through silence so a recovered packet supplies only its remaining on-time frames. An implementation can choose a different concealment, buffering or catch-up policy. FFplay, for example, adjusts video delay against a selected master and can drop late frames. <a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/fftools/ffplay.c">FFmpeg n9.1 ffplay, compute_target_delay and video_refresh</a></p>
    </AudioSection>
    <AudioSection id="independent-audio-clocks" title="Measure initial offset and independent-clock drift">
      <p>With an offset <var>b</var> in seconds and signed drift <var>d</var> in parts per million, indicated device time minus reference time at elapsed <var>t</var> is <var>b + t × d / 1,000,000</var>. At zero offset, +50 ppm over an hour is +180 ms, or +8,640 PCM frames at 48 kHz. A device clock with negative drift runs behind. Resampling under a feedback controller can keep an audio queue near its target as clocks diverge. <a href="https://www.rfc-editor.org/rfc/rfc3550.html#section-6.4.1">RFC 3550 clock mapping and nominal clock frequency estimation</a> · <Link to={audioChapterHref('resampling-and-clock-drift', 'clock-drift-correction')}>Compare fixed and adjusted read steps</Link></p>
      <IndependentClockLab />
    </AudioSection>
  </>
}
