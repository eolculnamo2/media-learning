import { curveStepAfter, line, scaleLinear } from 'd3'
import { useEffect, useMemo, useState } from 'react'
import {
  inspectPlaybackRing, playbackDeviceDefaults, simulatePlaybackDevice,
} from './audioPlaybackModel'
import type { PlaybackCallback, PlaybackDeviceSettings, PlaybackRing } from './audioPlaybackModel'

function spansText(spans: readonly { start: number; end: number }[]) {
  return spans.length > 0 ? spans.map(({ start, end }) => `[${start}, ${end})`).join(' + ') : 'None'
}

function milliseconds(microseconds: number) {
  return (microseconds / 1000).toFixed(3)
}

function RingSnapshot({ before, after }: { before: PlaybackRing; after: PlaybackRing }) {
  const x = scaleLinear([0, before.capacity], [119, 611])
  return <svg className="audio-playback-ring-chart" viewBox="0 0 620 140" aria-hidden="true">
    {[before, after].map((ring, index) => {
      const y = 26 + index * 61
      const { occupiedSpans, readLocation, writeLocation } = inspectPlaybackRing(ring)
      return <g key={index}>
        <text x="2" y={y + 13}>{index === 0 ? 'Before read' : 'After read'}</text>
        <rect className="audio-playback-ring-track" x={x(0)} width={x(ring.capacity) - x(0)} y={y} height="20" />
        {occupiedSpans.map(({ start, end }) => <rect className="presentation" key={start} x={x(start)} width={x(end) - x(start)} y={y} height="20" />)}
        <path className="audio-playback-read" d={`M${x(readLocation)} ${y - 11}v36`} />
        <text x={x(readLocation)} y={y - 14} textAnchor="middle">R</text>
        <path className="audio-playback-write" d={`M${x(writeLocation)} ${y - 3}v33`} />
        <text x={x(writeLocation)} y={y + 41} textAnchor="middle">W</text>
      </g>
    })}
  </svg>
}

function OccupancyTrace({ callbacks, initial, position }: {
  callbacks: readonly PlaybackCallback[]; initial: PlaybackRing; position: number
}) {
  const x = scaleLinear([0, callbacks.at(-1)?.timeUs ?? 1], [40, 608])
  const y = scaleLinear([0, initial.capacity], [102, 18])
  const points = [{ timeUs: 0, occupancy: initial.writeCursor - initial.readCursor }, ...callbacks.flatMap((step) => [
    { timeUs: step.timeUs, occupancy: step.beforeRead.writeCursor - step.beforeRead.readCursor },
    { timeUs: step.timeUs, occupancy: step.read.after.writeCursor - step.read.after.readCursor },
  ])]
  const path = line<typeof points[number]>().curve(curveStepAfter).x(point => x(point.timeUs)).y(point => y(point.occupancy))
  return <svg className="audio-playback-history" viewBox="0 0 620 148" aria-hidden="true">
    {y.ticks(4).map(value => <g key={value}>
      <path className="axis" d={`M40 ${y(value)}H608`} opacity=".35" />
      <text x="33" y={y(value) + 4} textAnchor="end">{value}</text>
    </g>)}
    <path className="audio-playback-occupancy" d={path(points) ?? undefined} />
    {callbacks.map(({ timeUs, read, writes }) => <g key={timeUs}>
      {writes.some(write => write.dropped || write.deferred) && <circle className="encoded" cx={x(timeUs)} cy="9" r="3" />}
      {read.underrunFrames > 0 && <circle className="fault" cx={x(timeUs)} cy="109" r="3" />}
    </g>)}
    <path d={`M${x(callbacks[position - 1]?.timeUs ?? 0)} 6V115`} className="audio-playback-selection" />
    {x.ticks(5).map(value => <text key={value} x={x(value)} y="129" textAnchor="middle">{value / 1000}</text>)}
    <text x="608" y="144" textAnchor="end">Elapsed time (ms)</text>
  </svg>
}

const settingsChoices = {
  sampleRate: { label: 'Nominal PCM rate (Hz)', values: [44100, 48000, 96000] },
  capacity: { label: 'Ring capacity (frames)', values: [480, 720, 960, 1440, 1920] },
  callbackFrames: { label: 'Callback size (frames)', values: [120, 240, 480] },
  producerPpm: { label: 'Producer speed offset (ppm)', values: [-250000, -100000, 0, 100000, 250000] },
  devicePpm: { label: 'Device speed offset (ppm)', values: [-100000, -100, 0, 100, 100000] },
  producerJitterUs: { label: 'Producer arrival jitter (µs)', values: [0, 500, 1000, 1500] },
} as const

export function AudioPlaybackLab() {
  const [settings, setSettings] = useState(playbackDeviceDefaults)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [stepMs, setStepMs] = useState(600)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { initial, callbacks, finished, deviceRateHz } = useMemo(() => simulatePlaybackDevice(settings), [settings])
  const step = callbacks[position - 1]
  const before = step?.beforeRead ?? initial
  const after = step?.read.after ?? initial
  const beforeRead = inspectPlaybackRing(before)
  const afterRead = inspectPlaybackRing(after)
  const inspected = callbacks.slice(0, position)
  const dropped = inspected.reduce((sum, row) => sum + row.writes.reduce((count, write) => count + write.dropped, 0), 0)
  const underrun = inspected.reduce((sum, row) => sum + row.read.underrunFrames, 0)
  const pressure = inspected.filter(row => row.writes.some(write => write.deferred > 0)).length
  const last = position === callbacks.length

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    function update() {
      setReducedMotion(preference.matches)
      if (preference.matches) setPlaying(false)
    }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!playing || last || reducedMotion) return
    const timer = window.setTimeout(() => {
      setPosition(position + 1)
      if (position + 1 === callbacks.length) setPlaying(false)
    }, stepMs)
    return () => window.clearTimeout(timer)
  }, [playing, position, last, callbacks.length, stepMs, reducedMotion])

  function seek(next: number) {
    setPosition(next)
    setPlaying(false)
  }

  function configure<Key extends keyof PlaybackDeviceSettings>(name: Key, value: PlaybackDeviceSettings[Key]) {
    setSettings(previous => ({ ...previous, [name]: value, prefill: name === 'capacity' ? Number(value) / 2 : previous.prefill }))
    seek(0)
  }

  const durationMs = (frames: number) => (frames * 1000 / deviceRateHz).toFixed(3)
  return <div className="audio-timeline-lab audio-playback-lab">
    <fieldset>
      <legend>Modeled producer and device</legend>
      <div className="audio-timeline-controls">
        {Object.entries(settingsChoices).map(([key, { label, values }]) => {
          const setting = key as keyof typeof settingsChoices
          return <label key={key}>{label}<select name={key} value={settings[setting]} onChange={event => configure(setting, Number(event.target.value))}>
            {values.map(value => <option key={value} value={value}>{value}</option>)}
          </select></label>
        })}
        <label>Overflow policy<select name="overflow" value={settings.overflow} onChange={event => configure('overflow', event.target.value as PlaybackDeviceSettings['overflow'])}>
          <option value="drop-newest">Drop unwritten suffix</option><option value="backpressure">Defer suffix and retry</option>
        </select></label>
        <label>Underrun policy<select name="underrun" value={settings.underrun} onChange={event => configure('underrun', event.target.value as PlaybackDeviceSettings['underrun'])}>
          <option value="play-partial">Play available PCM, then zeros</option><option value="wait-for-full">Keep queued PCM, play zeros</option>
        </select></label>
      </div>
    </fieldset>
    <p className="audio-playback-rate">Modeled device rate {deviceRateHz.toLocaleString('en-US', { maximumFractionDigits: 6 })} Hz · callback interval {durationMs(settings.callbackFrames)} ms at that rate · {settings.producerBlockFrames} frames per producer block.</p>
    <div className="audio-timeline-controls" role="group" aria-label="Callback trace controls">
      <button type="button" onClick={() => seek(position - 1)} disabled={position === 0}>Previous callback</button>
      <button type="button" onClick={() => seek(position + 1)} disabled={last}>Next callback</button>
      <button type="button" onClick={() => seek(0)}>Reset trace</button>
      <button type="button" disabled={last || reducedMotion} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play callbacks'}</button>
      <label>Trace speed<select name="speed" value={stepMs} onChange={event => setStepMs(Number(event.target.value))}>
        <option value="1200">0.5×</option><option value="600">1×</option><option value="300">2×</option>
      </select></label>
      <label>Inspect callback<input aria-valuetext={position === 0 ? 'Initial fill' : `Callback ${position} of ${callbacks.length}`} type="range" min="0" max={callbacks.length} value={position} onChange={event => seek(event.target.valueAsNumber)} /></label>
    </div>
    {reducedMotion && <p>Reduced motion is enabled. Use the previous and next buttons or the callback slider to inspect the trace.</p>}
    <div className="audio-playback-readout" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
      <p className="audio-playback-current"><strong>{step ? `Callback ${position} of ${callbacks.length} · ${milliseconds(step.timeUs)} ms` : 'Initial fill · 0.000 ms'}</strong>
        {last && (finished ? ' · Ring drained at end of stream.' : ' · Observation window ended with upstream or ring work remaining.')}</p>
      <div className="audio-playback-ring-readout">
        {[beforeRead, afterRead].map((snapshot, index) => <div key={index}>
          <strong>{index === 0 ? 'Before read' : 'After read'}</strong>
          <p>{snapshot.occupancy} of {snapshot.capacity} frames · {durationMs(snapshot.occupancy)} ms of queued PCM<br />
            Read slot {snapshot.readLocation} · write slot {snapshot.writeLocation}<br />
            Occupied slots {spansText(snapshot.occupiedSpans)}</p>
        </div>)}
      </div>
      {step && <p className="audio-playback-callback">
        Requested {step.read.requested} · played {step.read.played} · zeros {step.read.silence} frames.<br />
        Read slots {spansText(step.read.spans)} · held {step.read.held} · deferred suffix {step.pendingFrames} frames.<br />
        {step.read.underrunFrames} underrun frames · {step.read.tailPaddingFrames} final padding frames.
      </p>}
      <p className="audio-playback-totals">Through this step, {dropped} dropped frames, {underrun} underrun frames and {pressure} callback intervals with backpressure.</p>
    </div>
    <figure>
      <figcaption>Physical ring slots. Green marks queued PCM. R marks the next read slot and W the next write slot.</figcaption>
      <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Physical ring slot chart">
        <RingSnapshot before={before} after={after} />
      </div>
    </figure>
    <figure>
      <figcaption>Callback occupancy in sample frames. Purple marks an interval with rejected or deferred writes. Coral marks underruns. The vertical marker follows the selected step.</figcaption>
      <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Callback occupancy history">
        <OccupancyTrace callbacks={callbacks} initial={initial} position={position} />
      </div>
    </figure>
    {step && <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Producer attempt details">
      <table className="audio-timeline-table">
        <caption>Producer attempts since the previous callback</caption>
        <thead><tr><th scope="col">Time (ms)</th><th scope="col">Block</th><th scope="col">Requested</th><th scope="col">Written</th><th scope="col">Write slots</th><th scope="col">Dropped</th><th scope="col">Deferred</th></tr></thead>
        <tbody>{step.writes.length === 0
          ? <tr><td colSpan={7}>No producer attempt in this interval.</td></tr>
          : step.writes.map(write => <tr key={write.timeUs}>
            <td>{milliseconds(write.timeUs)}</td><td>{write.sourceBlock}{write.retry && ' (retry)'}</td><td>{write.requested}</td>
            <td>{write.written}</td><td>{spansText(write.spans)}</td><td>{write.dropped}</td><td>{write.deferred}</td>
          </tr>)}</tbody>
      </table>
    </div>}
  </div>
}
