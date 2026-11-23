import { scaleLinear } from 'd3'
import { useState } from 'react'
import { AudioTraceControls } from './AudioTraceControls'
import { ffmpegAudioFilterTrace, ffmpegAudioFrameMemory, ffmpegAudioRateCases, ffmpegFrameFormats } from './ffmpegAudioModel'
import type { FFmpegAudioRate, FFmpegFrameFormat } from './ffmpegAudioModel'
import { ffmpegAudioProbeData } from './ffmpegAudioProbeData'

export function FFmpegFrameMemory() {
  const [format, setFormat] = useState<FFmpegFrameFormat>('fltp')
  const [channels, setChannels] = useState(2)
  const [samples, setSamples] = useState(1025)
  const [sample, setSample] = useState(1024)
  const [channel, setChannel] = useState(1)
  const memory = ffmpegAudioFrameMemory(format, channels, samples)
  const address = memory.address(BigInt(sample), channel)
  const activePlane = memory.planes[address.pointer.plane]
  const x = scaleLinear().domain([0, Number(memory.planeBytes)]).range([0, 320])

  return <div className="audio-lab audio-ffmpeg-memory">
    <div className="audio-lab-header audio-ffmpeg-controls">
      <label>AVSampleFormat
        <select value={format} onChange={event => setFormat(event.target.value as FFmpegFrameFormat)}>
          {ffmpegFrameFormats.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>Channels
        <select value={channels} onChange={event => {
          const count = Number(event.target.value)
          setChannels(count)
          setChannel(count - 1)
        }}>
          <option value="2">2 · stereo</option>
          <option value="6">6 · layout provided separately</option>
          <option value="10">10 · layout provided separately</option>
        </select>
      </label>
      <label>nb_samples
        <select value={samples} onChange={event => {
          const count = Number(event.target.value)
          setSamples(count)
          setSample(count - 1)
        }}>
          {[512, 1024, 1025].map(count => <option key={count}>{count}</option>)}
        </select>
      </label>
      <label>Inspect channel index
        <select value={channel} onChange={event => setChannel(Number(event.target.value))}>
          {Array.from({ length: channels }, (_, index) => <option key={index}>{index}</option>)}
        </select>
      </label>
      <label>Sample index {sample}
        <input aria-label="Sample index" type="range" min="0" max={samples - 1} value={sample} onChange={event => setSample(Number(event.target.value))} />
      </label>
    </div>
    <div className="audio-stage-readout" aria-live="polite">
      <p><strong>{memory.planeCount} {memory.planeCount === 1 ? 'plane' : 'planes'}</strong> · <code>linesize[0]</code> {String(memory.planeBytes)} B · {String(memory.payloadBytes)} B PCM in total · {String(memory.allocatedBytes)} B requested for backing buffers</p>
      <p><code>{activePlane.lookup}</code>{activePlane.alias && <> aliases <code>{activePlane.alias}</code></>} · owner <code>{activePlane.reference}</code> · sample byte offset {String(address.planeOffset)} from the aligned plane pointer</p>
      <svg className="audio-ffmpeg-bytes" viewBox="0 0 320 24" role="img"
        aria-label={`Selected plane: ${memory.planePayload} payload bytes and ${memory.paddingBytes} line padding bytes`}>
        <rect width="320" height="24" fill="var(--audio-packaged)" opacity=".24" />
        <rect width={x(Number(memory.planePayload))} height="24" fill="var(--audio-pcm)" opacity=".68" />
        <line x1={x(Number(address.planeOffset))} x2={x(Number(address.planeOffset))} y1="0" y2="24" stroke="var(--text-h)" strokeWidth="2" />
      </svg>
      <p>Green is PCM, blue is line padding, and the marker locates the selected value. This plane has {String(memory.paddingBytes)} padding bytes. {memory.extendedBufCount} backing references use <code>extended_buf</code>.</p>
    </div>
  </div>
}

export function FFmpegNegotiation() {
  const [rate, setRate] = useState<FFmpegAudioRate>(48000)
  const [position, setPosition] = useState(0)
  const config = ffmpegAudioRateCases[rate]
  const trace = ffmpegAudioFilterTrace(rate)
  const event = trace[position]
  const x = scaleLinear().domain([0, 1024]).range([0, 320])
  return <div className="audio-lab audio-ffmpeg-negotiation">
    <div className="audio-lab-header">
      <label htmlFor="ffmpeg-audio-rate">Encoder sample-rate constraint</label>
      <select id="ffmpeg-audio-rate" value={rate} onChange={event => {
        setRate(Number(event.target.value) as FFmpegAudioRate)
        setPosition(0)
      }}>
        <option value="48000">48,000 Hz · requested command</option>
        <option value="44100">44,100 Hz · matching input</option>
      </select>
      <p><code>abuffer → volume → {config.converter ? 'auto_aresample_0 → ' : ''}aformat → abuffersink</code></p>
      <AudioTraceControls count={trace.length} position={position} onSelect={setPosition} onReset={() => {
        setRate(48000)
        setPosition(0)
      }} />
    </div>
    <div className="audio-stage-readout" aria-live="polite">
      <h3>{event.name}</h3>
      <p>Input is 44,100 Hz stereo <code>fltp</code>. Encoder input is {rate.toLocaleString('en-US')} Hz stereo <code>fltp</code> with time base <code>1/{rate}</code>. A decoded value of −0.4 becomes −0.2 in <code>volume</code>.</p>
      {event.arrival && <p>Filter sink PTS {event.arrival.pts} · {event.arrival.samples} frames arrive.</p>}
      {event.submissions.map(frame => <p key={frame.pts}>Encoder input PTS {frame.pts} · {frame.samples} frames submitted.</p>)}
      {event.name === 'Drain encoder' && <p>Send a null frame and receive remaining AAC packets until EOF. Mux them before writing the trailer.</p>}
      <svg className="audio-ffmpeg-bytes" viewBox="0 0 320 16" role="img" aria-label={`Modeled queue residual: ${event.queued} frames; encoder frame size 1024`}>
        <rect width="320" height="16" fill="var(--audio-surface)" stroke="var(--border)" />
        <rect width={x(event.queued)} height="16" fill="var(--audio-pcm)" />
      </svg>
      <p>Modeled queue residual {event.queued} frames · encoder frame size 1,024 frames</p>
    </div>
  </div>
}

export function FFmpegAudioProbes() {
  const [file, setFile] = useState(1)
  const { metadata, packets, frames } = ffmpegAudioProbeData[file]
  const pcmCount = frames.reduce((sum: number, frame) => sum + frame.samples, 0)
  return <div className="audio-lab audio-ffmpeg-probe">
    <div className="audio-lab-header">
      <label htmlFor="ffmpeg-audio-file">Recorded file</label>
      <select id="ffmpeg-audio-file" value={file} onChange={event => setFile(Number(event.target.value))}>
        {ffmpegAudioProbeData.map(({ metadata }, index) => <option key={metadata.file} value={index}>{metadata.file}</option>)}
      </select>
      <p><strong>{metadata.codec.toUpperCase()} {metadata.profile}</strong> (<code>{metadata.tag}</code>) · {metadata.rate.toLocaleString('en-US')} Hz · {metadata.channels} channels, {metadata.layout} · decoded <code>{metadata.format}</code> · brand <code>{metadata.brand}</code> · {metadata.bytes} file bytes</p>
      <p>Time base <code>{metadata.timeBase}</code> s/tick · start PTS {metadata.startPts} · duration {metadata.durationTicks} ticks / {metadata.streamSeconds} s · file duration {metadata.fileSeconds} s</p>
      <p><code>extradata</code> contains {metadata.extradataSize} bytes of AAC decoder configuration <code>{metadata.extradata}</code>. Stream <code>initial_padding</code> is {metadata.initialPadding} frames at this stream’s sample rate.</p>
    </div>
    <div className="audio-ffmpeg-table" role="region" aria-label="Encoded audio packet table" tabIndex={0}>
      <table>
        <caption>{packets.length} encoded packets · PTS, DTS and duration in track ticks</caption>
        <thead>
          <tr><th scope="col">PTS</th><th scope="col">DTS</th><th scope="col">Duration</th><th scope="col">Bytes</th><th scope="col">File offset</th><th scope="col">Skip frames</th><th scope="col">Discard frames</th></tr>
        </thead>
        <tbody>{packets.map(packet => <tr key={packet.pts}>
          <td>{packet.pts}</td><td>{packet.dts}</td><td>{packet.duration}</td><td>{packet.bytes}</td>
          <td>{packet.offset}</td><td>{packet.skip}</td><td>{packet.discard}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="audio-ffmpeg-table" role="region" aria-label="Decoded audio frame table" tabIndex={0}>
      <table>
        <caption>{frames.length} decoded AVFrames · {pcmCount.toLocaleString('en-US')} total sample frames</caption>
        <thead><tr><th scope="col">PTS (ticks)</th><th scope="col">Duration (ticks)</th><th scope="col">nb_samples per channel</th></tr></thead>
        <tbody>{frames.map(frame => <tr key={frame.pts}><td>{frame.pts}</td><td>{frame.duration}</td><td>{frame.samples}</td></tr>)}</tbody>
      </table>
    </div>
  </div>
}
