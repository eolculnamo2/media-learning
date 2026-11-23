import { Link } from 'react-router'
import { UniversePipeline } from '../../components/audio/UniversePipeline'
import { universeSources } from '../../components/audio/universePipeline'
import { AudioSection } from './AudioSection'

function Source({ name }: { name: keyof typeof universeSources }) {
  const { url, title } = universeSources[name]
  return <a href={url}>{title}</a>
}

export default function AudioUniverseChapter() {
  return (
    <>
      <AudioSection id="signal-chain" title="Where does the representation change?">
        <p>A dropout can start in a microphone, an encoded stream, or an output queue. To narrow it down, identify what crosses each boundary and which clock governs it. A microphone converts pressure in pascals (Pa) to voltage. An analog front end conditions the voltage for the ADC, which samples against the capture clock and quantizes the result as pulse-code modulation (PCM). A calibrated microphone sensitivity relates voltage to pressure. A PCM amplitude alone cannot recover that calibration. <Source name="mic" /> · <Source name="adc" /></p>
        <p>One <strong>sample frame</strong> holds a value for each channel at the same sample instant. At 48,000 frames/s, stereo carries 96,000 scalar values/s. Filtering and gain operate on those numeric values. An encoder instead emits coded payload plus information a decoder needs to interpret it. A container can carry coded payload alongside track metadata, or it can carry PCM directly. <Source name="wave" /> · <Source name="ffmpeg" /></p>
        <p>File offsets answer where bytes live. Media timestamps answer where the represented interval belongs. In a live path, arrival time governs when bytes become available. At playback, demuxing recovers timing and payload, decoding produces PCM, and the device consumes frames on its own clock. The audio graph’s render clock gives a scheduling reference, with device latency still to account for. <Source name="webcodecs" /> · <Source name="webAudio" /></p>
      </AudioSection>

      <AudioSection id="pipeline" title="Microphone-to-speaker pipeline">
        <p>Choose a preset and select a stage to trace the same interval through the path. The marker follows one sample index in the first channel wherever the model can show PCM or its analog reference. Encoded stages show a bitrate budget for the interval. The model uses a synthetic tone, a simple gain change, and labeled codec payload estimates.</p>
        <UniversePipeline />
      </AudioSection>

      <AudioSection id="worked-example" title="Track duration, payload, and overhead">
        <p>In the AAC / MP4 preset, the native FFmpeg 8.0 AAC encoder’s 1,024-sample frame size gives the model one coded interval at 48,000 frames/s. A different AAC configuration can use a different frame length. The PCM input in this example has two channels with 16 bits of storage per value. <Source name="aac" /></p>
        <dl className="audio-math">
          <div><dt>Duration</dt><dd>1,024 frames ÷ 48,000 frames/s = 8/375 s ≈ 21.333 ms</dd></div>
          <div><dt>PCM payload</dt><dd>1,024 frames × 2 channels × 2 bytes/value = 4,096 bytes</dd></div>
          <div><dt>Encoded budget</dt><dd>128,000 bits/s × (8/375 s) ÷ 8 bits/byte ≈ 341 bytes on average</dd></div>
        </dl>
        <p>Double the channel count with the frame count held fixed and the PCM payload doubles while the duration stays fixed. For the same reason, moving a 20 ms Opus packet advances the RTP timestamp by 960 ticks on its 48 kHz clock, including for stereo. The interval of an access unit or packet accounts for media time. Encoder accumulation, lookahead, packaging, jitter buffering, decoding, and device buffering can all add end-to-end delay. <Source name="opus" /> · <Source name="webAudio" /></p>
        <p>The 341-byte figure is rounded from the assumed average bitrate. Actual AAC access units can vary in size. Container bytes include configuration, sample sizes and offsets, timing and other metadata. In the browser fMP4 path, the initialization segment carries setup and media segments carry fragment metadata and payload. The <Link to="/manifests">manifest</Link> describes how to find the segments. <Source name="aac" /> · <Source name="isobmff" /></p>
      </AudioSection>

      <AudioSection id="practice" title="Predict what survives a remux">
        <p>You have a progressive MP4 with AAC audio and need fMP4 output. Compare the <strong>Remux AAC</strong> and <strong>Transcode AAC</strong> presets. Predict what happens to the encoded audio payload, its byte offset, and your ability to halve the PCM amplitude in each path.</p>
        <details className="audio-exercise">
          <summary>Reveal the remux and transcode paths</summary>
          <p>Remuxing with a compatible mapping forwards the existing AAC payload (unit A in the model). The new container writes its own timing and byte locations. A gain filter needs decoded PCM, so the transcode path decodes unit A, reduces the sample amplitudes, and encodes a new unit B. In FFmpeg 8.0, stream copy forwards packets from demuxer to muxer without decoding, filtering, or encoding. <Source name="ffmpeg" /></p>
        </details>
        <p>For diagnosis, inspect the earliest boundary where the representation differs from your expectation. If a WAV reports six channels but a center test signal comes from the wrong speaker, start with the format’s channel mask and the channel order in memory. If decoded output arrives late and playback stutters, track PCM queue occupancy and the device drain rate. <Source name="channelMask" /> · <Link to="/webcodecs#api-pipelines">Browser audio queues</Link></p>
      </AudioSection>
    </>
  )
}
