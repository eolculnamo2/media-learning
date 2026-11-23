import { scaleBand, scaleLinear, scalePoint } from 'd3'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AudioTraceControls } from './AudioTraceControls'
import { browserAudioArchitecture, browserAudioRates, browserWorkletTrace } from './browserAudioModel'
import type { BrowserAudioPath } from './browserAudioModel'
import { probeBrowserAudio } from './browserAudioProbe'
import type { AudioProbeResult } from './browserAudioProbe'

const architecturePaths: BrowserAudioPath[] = ['native', 'mse', 'custom']

export function BrowserAudioArchitecture() {
  const [path, setPath] = useState<BrowserAudioPath>('native')
  const [selected, setSelected] = useState(0)
  const architecture = browserAudioArchitecture[path]
  const [name, description] = architecture.stages[selected]
  const x = scalePoint<number>().domain([0, 1, 2, 3]).range([12.5, 87.5])
  return <div className="audio-lab audio-browser-architecture">
    <div className="audio-lab-header">
      <label htmlFor="browser-audio-path">Playback path</label>
      <select id="browser-audio-path" value={path} onChange={event => {
        setPath(event.target.value as BrowserAudioPath)
        setSelected(0)
      }}>
        {architecturePaths.map(id => <option key={id} value={id}>{browserAudioArchitecture[id].title}</option>)}
      </select>
      <div className="audio-browser-stages" role="group" aria-label="Playback responsibilities">
        <svg width="100%" height="100%" aria-hidden="true">
          <line x1={`${x(0)}%`} x2={`${x(3)}%`} y1="50%" y2="50%" />
        </svg>
        {architecture.stages.map(([label], index) => <button
          key={label} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}
        >{label}</button>)}
      </div>
    </div>
    <div className="audio-stage-readout" aria-live="polite">
      <h3>{name}</h3>
      <p>{description}</p>
      <Link to={architecture.route}>{architecture.link}</Link>
    </div>
  </div>
}

export function BrowserWorkletTrace() {
  const [late, setLate] = useState(false)
  const [position, setPosition] = useState(0)
  const trace = browserWorkletTrace(late)
  const stage = trace[position]
  const { capacity, contextRate } = browserAudioRates
  const x = scaleBand<number>().domain(trace.map((_, index) => index)).range([10, 402]).padding(0.18)
  const y = scaleLinear().domain([0, capacity]).range([90, 8])
  return <div className="audio-lab audio-browser-worklet">
    <div className="audio-lab-header">
      <label htmlFor="browser-audio-arrival">PCM arrival</label>
      <select id="browser-audio-arrival" value={late ? 'late' : 'ready'} onChange={event => {
        setLate(event.target.value === 'late')
        setPosition(0)
      }}>
        <option value="ready">Ready before first quantum</option>
        <option value="late">One quantum late</option>
      </select>
      <AudioTraceControls position={position} count={trace.length} onSelect={setPosition} onReset={() => {
        setLate(false)
        setPosition(0)
      }} />
    </div>
    <div className="audio-browser-queue">
      <svg viewBox="0 0 412 116" role="img" aria-label="Modeled worklet ring occupancy by stage. The current stage and frame counts appear below.">
        <line x1="10" x2="402" y1={y(0)} y2={y(0)} />
        <line x1="10" x2="402" y1={y(capacity)} y2={y(capacity)} strokeDasharray="4 4" />
        {trace.map(({ name, occupancy, tone }, index) => {
          const left = x(index)!
          const barWidth = x.bandwidth()
          return <g key={name} data-representation={tone}>
            {index === position && <rect x={left} y="8" width={barWidth} height="82" className="audio-browser-selection" />}
            <rect x={left + 3} y={y(occupancy)} width={barWidth - 6} height={Math.max(3, y(0) - y(occupancy))} />
            <text x={left + barWidth / 2} y="106" textAnchor="middle">{index + 1}</text>
          </g>
        })}
      </svg>
      <p>Bars show queued PCM frames. Dashed line marks capacity. A pink mark indicates a missed callback.</p>
    </div>
    <div className="audio-stage-readout" aria-live="polite">
      <h3>{position + 1}. {stage.name}</h3>
      <p>{stage.detail}</p>
      <dl className="audio-browser-counts">
        <div><dt>Queue</dt><dd>{stage.occupancy} / {capacity} frames · {(stage.occupancy / contextRate * 1000).toFixed(3)} ms</dd></div>
        <div><dt>Graph position</dt><dd>{stage.renderFrame} frames · {(stage.renderFrame / contextRate * 1000).toFixed(3)} ms</dd></div>
        <div><dt>Rendered</dt><dd>{stage.rendered} program frames · {stage.underrun} underrun frames</dd></div>
      </dl>
    </div>
  </div>
}

export function BrowserAudioProbes() {
  const request = useRef<AbortController | null>(null)
  const [results, setResults] = useState<AudioProbeResult[]>([])
  const [running, setRunning] = useState(false)
  useEffect(() => () => request.current?.abort(), [])

  async function run() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setRunning(true)
    setResults([])
    try {
      await probeBrowserAudio(controller.signal, result => setResults(previous => [...previous, result]))
    } finally {
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  return <div className="audio-lab audio-browser-probes">
    <div className="audio-lab-header">
      <button type="button" disabled={running} onClick={() => { void run() }}>Run capability checks</button>
      <p role="status">{running ? `Checking · ${results.length} results available` : results.length ? `${results.length} checks complete` : 'Ready to check this browser'}</p>
    </div>
    {results.length > 0 && <ul aria-label="Browser audio probe results">
      {results.map(({ name, request, status, detail }) => <li key={name + request} data-status={status}>
        <h3>{name} <span>{status}</span></h3>
        <code>{request}</code>
        <p>{detail}</p>
      </li>)}
    </ul>}
  </div>
}
