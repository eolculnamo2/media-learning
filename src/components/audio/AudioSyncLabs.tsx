import { scaleLinear } from 'd3'
import { useState } from 'react'
import { addRational, formatDecimal, formatFraction, multiplyRational, rational, roundRational, subtractRational } from '../../data/exactRational'
import type { Rational } from '../../data/exactRational'
import { AudioTraceControls } from './AudioTraceControls'
import { DspPlot } from './DspPlot'
import { audioVideoGrid, independentClockError, playbackCallbackMs, simulatePlayback } from './audioSyncModel'
import { videoClockRates } from './audioTimingModel'
import type { VideoClockRate } from './audioTimingModel'

const sampleRates = [32000, 44100, 48000, 88200, 96000, 192000]
const units = [480, 960, 1024, 1152, 1536, 2048, 4096]
const toNumber = (value: Rational) => Number(value.numerator) / Number(value.denominator)
const toMs = (seconds: Rational) => multiplyRational(seconds, rational(1000n))
const boundedInteger = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(value || 0)))

export function AudioVideoGridLab() {
  const [sampleRate, setSampleRate] = useState(48000)
  const [unit, setUnit] = useState(1024)
  const [videoRate, setVideoRate] = useState<VideoClockRate>('30000/1001')
  const [audioUs, setAudioUs] = useState(0)
  const [videoUs, setVideoUs] = useState(0)
  const [showBoundary, setShowBoundary] = useState(false)
  const audioOrigin = rational(BigInt(audioUs), 1000000n)
  const videoOrigin = rational(BigInt(videoUs), 1000000n)
  const { audioPeriod, videoPeriod, boundary } = audioVideoGrid(BigInt(sampleRate), BigInt(unit), videoRate, audioOrigin, videoOrigin)
  const start = showBoundary && boundary ? subtractRational(boundary.first, rational(1n, 10n)) : rational(BigInt(Math.min(audioUs, videoUs)), 1000000n)
  const span = rational(1n, 5n)
  const x = scaleLinear([0, 200], [105, 677])
  function points(origin: Rational, interval: Rational) {
    const difference = subtractRational(start, origin)
    const index = roundRational(rational(difference.numerator * interval.denominator, difference.denominator * interval.numerator), 'ceil')
    const first = index < 0n ? 0n : index
    const markers: { position: number; label: string }[] = []
    for (let current = first; ; current++) {
      const relative = subtractRational(addRational(origin, multiplyRational(interval, rational(current))), start)
      if (relative.numerator * span.denominator > span.numerator * relative.denominator) break
      markers.push({ position: x(toNumber(toMs(relative))), label: current.toString() })
    }
    return markers
  }
  const audio = points(audioOrigin, audioPeriod)
  const video = points(videoOrigin, videoPeriod)
  const common = boundary && toNumber(toMs(subtractRational(boundary.first, start)))
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>PCM rate (Hz)<select value={sampleRate} onChange={event => setSampleRate(Number(event.target.value))}>{sampleRates.map(rate => <option key={rate}>{rate}</option>)}</select></label>
      <label>PCM frames per coded unit<select value={unit} onChange={event => setUnit(Number(event.target.value))}>{units.map(size => <option key={size}>{size}</option>)}</select></label>
      <label>Video frame rate (fps)<select value={videoRate} onChange={event => setVideoRate(event.target.value as VideoClockRate)}>{Object.keys(videoClockRates).map(rate => <option key={rate}>{rate}</option>)}</select></label>
      <label>Audio origin (µs)<input type="number" min="-1000000" max="1000000" value={audioUs} onChange={event => setAudioUs(boundedInteger(event.target.valueAsNumber, -1000000, 1000000))} /></label>
      <label>Video origin (µs)<input type="number" min="-1000000" max="1000000" value={videoUs} onChange={event => setVideoUs(boundedInteger(event.target.valueAsNumber, -1000000, 1000000))} /></label>
      <button type="button" disabled={!boundary} onClick={() => setShowBoundary(!showBoundary)}>{showBoundary ? 'Show timeline start' : 'Center first shared boundary'}</button>
    </div>
    <output aria-live="polite">Audio unit · {formatFraction(audioPeriod)} s. Video frame · {formatFraction(videoPeriod)} s.
      {boundary ? <> First shared boundary · {formatFraction(boundary.first)} s at audio unit {boundary.audioIndex.toString()} and video frame {boundary.videoIndex.toString()}. Repeats every {formatFraction(boundary.period)} s.</> : ' The configured grids share no exact boundary.'}
    </output>
    <figure>
      <figcaption>Blue marks audio units, green marks video frames, and the dashed line marks the first exact coincidence when visible. Window begins at {formatFraction(start)} s.</figcaption>
      <svg viewBox="0 0 690 115" role="img" aria-label="Audio access-unit and video frame boundaries in a shared 200 ms window">
        <text x="4" y="31">Audio units</text><text x="4" y="64">Video frames</text>
        <path className="axis" d="M105 28H677M105 61H677M105 86H677" />
        {audio.map(point => <g key={point.label}><rect className="decode" x={point.position - 1} y="22" width="2" height="12" /><title>Audio unit {point.label}</title></g>)}
        {video.map(point => <g key={point.label}><rect className="presentation" x={point.position - 1} y="55" width="2" height="12" /><title>Video frame {point.label}</title></g>)}
        {common !== undefined && common >= 0 && common <= 200 && <path d={`M${x(common)} 11V77`} stroke="currentColor" strokeDasharray="2 3" />}
        {x.ticks(4).map(time => <text key={time} x={x(time)} y="102" textAnchor="middle">{time}</text>)}
        <text x="4" y="102">Relative ms</text>
      </svg>
    </figure>
  </div>
}

const playbackDefaults = { networkMs: 30, earlyBufferMs: 70, jitterMs: 20, outputMs: 20, driftPpm: 50 }
const playbackFields = [
  ['networkMs', 'Network delay (ms)', 0, 200],
  ['earlyBufferMs', 'Startup buffer (ms)', 0, 300],
  ['jitterMs', 'Network jitter (ms)', 0, 160],
  ['outputMs', 'Device output latency (ms)', 0, 100],
  ['driftPpm', 'Audio device drift (ppm)', -5000, 5000],
] as const

export function PlaybackSchedulerLab() {
  const [settings, setSettings] = useState(playbackDefaults)
  const [index, setIndex] = useState(10)
  const trace = simulatePlayback(settings)
  const row = trace[index]
  const future = trace.at(-1)?.now ?? 1200
  function changePosition(position: number) { setIndex(position) }
  return <div className="audio-timeline-lab">
    <p>Modeled 48 kHz audio packets and 25 fps video. Every {playbackCallbackMs} ms, the model admits arrived packets, completes or submits decode work, consumes PCM according to the device clock, and evaluates which video frame to show. It fills an unmet audio deadline with silence and discards PCM that arrives after its intended callback.</p>
    <div className="audio-timeline-controls">
      {playbackFields.map(([key, label, min, max]) => <label key={key}>{label}<input type="number" min={min} max={max} value={settings[key]}
        onChange={event => setSettings({ ...settings, [key]: boundedInteger(event.target.valueAsNumber, min, max) })} /></label>)}
      <button type="button" onClick={() => { setSettings({ networkMs: 20, earlyBufferMs: 0, jitterMs: 140, outputMs: 0, driftPpm: 2000 }); setIndex(18) }}>Load late arrivals</button>
      <label>Observe callback at {row.now} ms<input type="range" min="0" max={trace.length - 1} value={index} onChange={event => changePosition(Number(event.target.value))} /></label>
    </div>
    <AudioTraceControls position={index} count={trace.length} onSelect={changePosition} onReset={() => { setSettings(playbackDefaults); setIndex(0) }} />
    <div aria-live="polite" data-playback-readout>
      <dl className="audio-timeline-details">
        <dt>Encoded queue</dt><dd>{row.encodedPackets} packets waiting · {row.inDecoder === undefined ? 'decoder idle' : `decoding packet ${row.inDecoder}`}</dd>
        <dt>Decoded queue and device</dt><dd>{row.decodedFrames} PCM frames queued · device requested {row.callbackFrames} · delivered {row.delivered} PCM · {row.silence} silence frames this callback ({row.silenceTotal} cumulative).</dd>
        <dt>Video display deadline</dt><dd>{row.now} ms · audio master {row.masterFrames} PCM frames relative to origin · {row.action}{row.shown >= 0 && ` frame ${row.shown}`} · {row.dropped} dropped at this deadline.</dd>
      </dl>
    </div>
    <DspPlot title="Encoded queue" xLabel="Monotonic time (ms)" yLabel="Packets" xDomain={[0, future]}
      yDomain={[0, Math.max(1, ...trace.map(point => point.encodedPackets))]} markerX={row.now}
      series={[{ kind: 'input', label: 'Encoded packets awaiting decode', points: trace.map(point => ({ x: point.now, y: point.encodedPackets })) }]} />
    <DspPlot title="Decoded queue and missed PCM deadlines" xLabel="Monotonic time (ms)" yLabel="PCM frames" xDomain={[0, future]}
      yDomain={[0, Math.max(1, ...trace.map(point => Math.max(point.decodedFrames, point.silence)))]} markerX={row.now}
      series={[
        { kind: 'output', label: 'Decoded frames queued', points: trace.map(point => ({ x: point.now, y: point.decodedFrames })) },
        { kind: 'secondary', label: 'Silence frames at each callback', points: trace.map(point => ({ x: point.now, y: point.silence })) },
      ]} />
  </div>
}

export function IndependentClockLab() {
  const [offset, setOffset] = useState(15)
  const [ppm, setPpm] = useState(50)
  const [seconds, setSeconds] = useState(3600)
  const [rate, setRate] = useState(48000)
  const [video, setVideo] = useState<VideoClockRate>('30000/1001')
  const error = (time: number) => independentClockError(rational(BigInt(time)), rational(BigInt(offset), 1000n), BigInt(ppm), BigInt(rate), video)
  const start = toNumber(error(0).milliseconds)
  const end = error(seconds)
  const endMs = toNumber(end.milliseconds)
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>Initial clock offset (ms)<input type="number" min="-1000" max="1000" value={offset} onChange={event => setOffset(boundedInteger(event.target.valueAsNumber, -1000, 1000))} /></label>
      <label>Device clock drift (ppm)<input type="number" min="-1000" max="1000" value={ppm} onChange={event => setPpm(boundedInteger(event.target.valueAsNumber, -1000, 1000))} /></label>
      <label>Elapsed reference seconds<input type="number" min="1" max="604800" value={seconds} onChange={event => setSeconds(boundedInteger(event.target.valueAsNumber, 1, 604800))} /></label>
      <label>Nominal sample rate (Hz)<select value={rate} onChange={event => setRate(Number(event.target.value))}>{sampleRates.map(sampleRate => <option key={sampleRate}>{sampleRate}</option>)}</select></label>
      <label>Frame duration at (fps)<select value={video} onChange={event => setVideo(event.target.value as VideoClockRate)}>{Object.keys(videoClockRates).map(fps => <option key={fps}>{fps}</option>)}</select></label>
    </div>
    <output aria-live="polite">Device time minus reference time · {formatDecimal(end.milliseconds, 6)} ms · {formatFraction(end.audioFrames)} PCM frames · {formatFraction(end.videoFrames)} video frame durations.</output>
    <DspPlot title="Independent device clock error" xLabel="Reference time (s)" yLabel="Error (ms)"
      xDomain={[0, seconds]} yDomain={[Math.min(-1, start, endMs), Math.max(1, start, endMs)]}
      series={[
        { kind: 'output', label: 'Offset plus drift', points: [{ x: 0, y: start }, { x: seconds, y: endMs }] },
        { kind: 'target', label: 'Reference clock', points: [{ x: 0, y: 0 }, { x: seconds, y: 0 }] },
      ]} />
  </div>
}
