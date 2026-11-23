import { line, scaleLinear, scalePoint } from 'd3'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AudioTraceControls } from './AudioTraceControls'
import {
  defaultUniversePreset,
  inspectUniverseStage,
  representationNames,
  tracePoint,
  universeMetrics,
  universePresets,
} from './universePipeline'
import type { UniverseStageId } from './universePipeline'

function PipelineDiagram({ stages, position, onSelect }: {
  stages: readonly ReturnType<typeof inspectUniverseStage>[]
  position: number
  onSelect: (position: number) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const node = useRef<HTMLButtonElement>(null)
  const width = stages.length * 146
  const positions = stages.map((_, index) => String(index))
  const x = scalePoint(positions, [73, width - 73])
  const connectors = line<string>().x((index) => x(index) ?? 0).y(() => 39)(positions) ?? undefined

  useLayoutEffect(() => {
    const container = viewport.current
    const selected = node.current
    if (!container || !selected) return
    const left = selected.offsetLeft - selected.offsetWidth / 2
    const right = left + selected.offsetWidth
    if (left < container.scrollLeft) container.scrollLeft = left - 5
    if (right > container.scrollLeft + container.clientWidth) container.scrollLeft = right - container.clientWidth + 5
  }, [position, stages.length])

  return (
    <div className="audio-chain-scroll" ref={viewport}>
      <div className="audio-chain" style={{ width }} role="group" aria-label="Signal path stages">
        <svg aria-hidden="true" width={width} height={78} className="audio-chain-links">
          <path d={connectors} fill="none" stroke="currentColor" />
          {positions.slice(1).map((index) => <path key={index} transform={`translate(${(x(index) ?? 0) - 73},39)`} d="M-3,-4 L2,0 L-3,4" fill="none" stroke="currentColor" />)}
        </svg>
        {stages.map(({ title, representation }, index) => (
          <button key={title} ref={position === index ? node : undefined} type="button" className="audio-stage"
            style={{ left: x(String(index)) }} data-representation={representation} aria-pressed={position === index}
            onClick={() => onSelect(index)}>
            {title}
          </button>
        ))}
      </div>
    </div>
  )
}

const previewMs = 3
const pressureTrace = { value: 'pressurePa', axis: 'Pa', extent: 0.2, label: 'Sound pressure' } as const
const voltageTrace = { value: 'microphoneMv', axis: 'mV', extent: 2, label: 'Capsule output voltage' } as const
const captureTrace = { value: 'pcm', axis: 'FS', extent: 0.2, label: 'Quantized PCM' } as const
const gainTrace = { value: 'processed', axis: 'FS', extent: 0.2, label: 'Processed PCM' } as const

function SignalPlot({ sampleRate, bits, gain, stageId, sample, onSample }: {
  sampleRate: number
  bits: 16 | 24
  gain: number
  stageId: UniverseStageId
  sample: number
  onSample: (sample: number) => void
}) {
  const analog = stageId === 'pressure' || stageId === 'microphone'
  const trace = stageId === 'pressure' ? pressureTrace
    : stageId === 'microphone' ? voltageTrace
      : stageId === 'adc' ? captureTrace
        : gainTrace
  const sampleLimit = sampleRate * previewMs / 1000
  const x = scaleLinear([0, previewMs], [51, 522])
  const y = scaleLinear([-trace.extent, trace.extent], [100, 20])
  const points = Array.from({ length: sampleLimit + 1 }, (_, index) => {
    const t = index / sampleRate
    return { ms: t * 1000, ...tracePoint(t, bits, gain) }
  })
  const point = points[sample]
  const curve = line<typeof point>().x((datum) => x(datum.ms)).y((datum) => y(datum[trace.value]))
  const guide = [0, 1, 2, 3]
  const isReference = stageId === 'decode' || stageId === 'buffer' || stageId === 'output' || stageId === 'wavRead'
  const caption = isReference ? 'Reference PCM for the tagged interval' : trace.label

  return (
    <figure className="audio-signal" data-representation={analog ? 'physical' : 'pcm'}>
      <figcaption>{caption} · First {previewMs} ms of the first channel</figcaption>
      <svg viewBox="0 0 540 135" role="img" aria-label={`${caption} over three milliseconds. Use the sample index slider for exact values.`}>
        {[trace.extent, 0, -trace.extent].map((value) => (
          <g key={value} transform={`translate(0,${y(value)})`}>
            <path d="M 51 0 H 522" className="audio-gridline" />
            <text x={45} textAnchor="end" dy="0.32em">{value}</text>
          </g>
        ))}
        <text x={51} y={13}>{trace.axis}</text>
        {guide.map((time) => <text key={time} x={x(time)} y={122} textAnchor="middle">{time === previewMs ? `${time} ms` : time}</text>)}
        {analog
          ? <path d={curve(points) ?? undefined} fill="none" className="audio-signal-curve" />
          : points.map((datum) => <path key={datum.ms} d={`M${x(datum.ms)},${y(0)} V${y(datum[trace.value])}`} className="audio-signal-stem" />)}
        <circle cx={x(point.ms)} cy={y(point[trace.value])} r={4} className="audio-signal-point" />
      </svg>
      <label htmlFor="universe-sample-index">Sample index</label>
      <input id="universe-sample-index" type="range" min={0} max={sampleLimit} value={sample} onChange={(event) => onSample(Number(event.target.value))} />
      <output htmlFor="universe-sample-index">
        {sample} · {point.ms.toFixed(4)} ms · {point[trace.value].toFixed(5)} {trace.axis}
        {stageId === 'adc' && ` · integer code ${point.code}`}
      </output>
      {isReference && <small>The plot shows reference samples for the same interval. Codec reconstruction and device response are modeled only as stages.</small>}
    </figure>
  )
}

function PayloadBudget({ pcmBytes, budgetBytes }: { pcmBytes: number; budgetBytes: number }) {
  const width = scaleLinear([0, pcmBytes], [0, 460])
  return (
    <figure className="audio-signal audio-budget">
      <figcaption>Same represented interval · Bytes before container and transport overhead</figcaption>
      <svg viewBox="0 0 540 88" role="img" aria-label={`${pcmBytes} PCM bytes and about ${budgetBytes} modeled codec payload bytes.`}>
        <rect x={10} y={9} width={width(pcmBytes)} height={24} rx={3} data-representation="pcm" />
        <text x={18} y={26}>PCM · {pcmBytes.toLocaleString()} B</text>
        <rect x={10} y={45} width={width(budgetBytes)} height={24} rx={3} data-representation="encoded" />
        <text x={18 + width(budgetBytes)} y={62}>Modeled payload · ≈ {budgetBytes.toLocaleString()} B</text>
      </svg>
    </figure>
  )
}

export function UniversePipeline() {
  const [presetId, setPresetId] = useState(defaultUniversePreset.id)
  const [position, setPosition] = useState(0)
  const [sample, setSample] = useState(0)
  const preset = universePresets.find(({ id }) => id === presetId) ?? defaultUniversePreset
  const stages = preset.stages.map((id) => inspectUniverseStage(preset, id))
  const selected = stages[position]
  const stageId = preset.stages[position]
  const metrics = universeMetrics(preset)

  const changePreset = (id: string) => {
    setPresetId(id)
    setPosition(0)
    setSample(0)
  }

  return (
    <div className="audio-lab">
      <div className="audio-lab-header">
        <label htmlFor="universe-preset">Pipeline preset</label>
        <select id="universe-preset" value={preset.id} onChange={(event) => changePreset(event.target.value)}>
          {universePresets.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <p>{preset.description}</p>
        <p className="audio-metadata"><b>Tagged interval A</b> · {metrics.sampleFrames.toLocaleString()} / {preset.sampleRate.toLocaleString()} s
          {' '}≈ {metrics.durationMs.toFixed(3)} ms · {preset.channels.join(' / ')} · {preset.storageBits}-bit input PCM</p>
      </div>
      <PipelineDiagram stages={stages} position={position} onSelect={setPosition} />
      <ul className="audio-legend" aria-label="Representation legend">
        {Object.entries(representationNames).map(([id, label]) => <li key={id} data-representation={id}>{label}</li>)}
      </ul>
      <AudioTraceControls position={position} count={stages.length} onSelect={setPosition} onReset={() => changePreset(defaultUniversePreset.id)} />
      <div className="audio-stage-readout">
        <div className="audio-stage-title" data-representation={selected.representation} role="status" aria-atomic="true">
          <strong>{selected.title}</strong> · Stage {position + 1} of {stages.length} · {representationNames[selected.representation]}
        </div>
        <dl className="audio-boundaries">
          <div><dt>Input</dt><dd>{selected.input}</dd></div>
          <div><dt>Output</dt><dd>{selected.output}</dd></div>
        </dl>
        <dl className="audio-stage-facts">
          <div><dt>Responsibility</dt><dd>{selected.responsibility}</dd></div>
          <div><dt>How it works</dt><dd>{selected.algorithm}</dd></div>
          <div><dt>Common error</dt><dd>{selected.failure}</dd></div>
        </dl>
        {(selected.representation === 'physical' || selected.representation === 'pcm') && (
          <SignalPlot
            sampleRate={preset.sampleRate} bits={preset.storageBits} gain={stageId === 'decode' && preset.id === 'transcode' ? 1 : preset.gain}
            stageId={stageId} sample={sample} onSample={setSample}
          />
        )}
        {selected.representation === 'encoded' && metrics.budgetBytes !== undefined && (
          <PayloadBudget pcmBytes={metrics.pcmBytes} budgetBytes={metrics.budgetBytes} />
        )}
        {(selected.sources.length > 0 || selected.related.length > 0) && (
          <ul className="audio-related" aria-label="Stage references">
            {selected.sources.map(({ url, title }) => <li key={url}><a href={url}>{title}</a></li>)}
            {selected.related.map(({ href, title }) => <li key={href}><Link to={href}>{title}</Link></li>)}
          </ul>
        )}
      </div>
    </div>
  )
}
