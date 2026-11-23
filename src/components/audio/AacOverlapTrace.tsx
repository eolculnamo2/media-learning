import { line, scaleLinear } from 'd3'
import { useState } from 'react'
import { AudioTraceControls } from './AudioTraceControls.tsx'
import { aacTrimTimeline } from './aacTraceModel.ts'

const inputFrames = 2400n
const primingFrames = 1024n
const unitFrames = 1024n
const trace = aacTrimTimeline(inputFrames, primingFrames, unitFrames)
const starts = Array.from({ length: Number(trace.accessUnits) }, (_, index) => index * Number(unitFrames))

const stages = [
  ['Input PCM', 'The modeled 48 kHz encoder receives 2,400 sample frames. The original input starts at index zero. Its position in the decoded buffer starts after the supplied priming.'],
  ['Window and transform', 'Each modeled long MDCT spans 2,048 core sample frames and advances by 1,024. Neighboring windows share 1,024 input positions. The left and right edges use extension beyond the displayed clip.'],
  ['Coded access units', 'The transform advances once per access unit here. Scale factors, spectral codewords and side information occupy variable numbers of bits. The AU bars use sample time as their width.'],
  ['Inverse and overlap-add', 'Each inverse window contributes to two adjacent intervals. Overlap-add releases one 1,024-frame hop for each AU under this model. Four decoded hops contain 4,096 sample frames.'],
  ['Apply presentation trim', 'Use track timing or explicit trim metadata to discard priming and padding in decoded coordinates. Rebase the retained range to the timeline origin.'],
] as const

const trimPolicies = {
  full: { label: 'Front and end trim', start: trace.presentationStart, end: trace.presentationEnd },
  front: { label: 'Front trim only', start: trace.presentationStart, end: trace.decodedFrames },
  end: { label: 'End trim only', start: 0n, end: trace.presentationEnd },
  none: { label: 'No trim metadata', start: 0n, end: trace.decodedFrames },
} as const

function OverlapPlot({ stage, selectedUnit, trim }: {
  stage: number; selectedUnit: number; trim: typeof trimPolicies[keyof typeof trimPolicies]
}) {
  const hop = Number(unitFrames)
  const x = scaleLinear([-hop, Number(trace.decodedFrames)], [106, 632])
  const wave = Array.from({ length: 41 }, (_, i) => {
    const u = i / 40
    return { position: 2 * hop * u, gain: Math.sin(Math.PI * u) }
  })
  const unitsEnd = Number(trace.decodedFrames)
  return <div className="aac-plot-scroll">
    <svg className="aac-overlap-plot" viewBox="0 0 648 236" aria-hidden="true">
      <g className="aac-grid">
        {[-hop, ...starts, unitsEnd].map((start) => <path key={start} d={`M${x(start)},13V205`} />)}
      </g>
      <g data-emphasis={stage === 0}>
        <text x="4" y="27">Input (aligned)</text>
        <rect className="aac-pcm" x={x(Number(primingFrames))} y="15" width={x(Number(inputFrames)) - x(0)} height="15" />
      </g>
      <g data-emphasis={stage === 1}>
        <text x="4" y="65">Long windows</text>
        {starts.map((start, index) => <path key={start} className="aac-window" data-selected={index === selectedUnit}
          d={line<typeof wave[number]>().x((point) => x(start - hop + point.position)).y((point) => 77 - 36 * point.gain)(wave) ?? undefined} />)}
      </g>
      <g data-emphasis={stage === 2}>
        <text x="4" y="106">Access units</text>
        {starts.map((start, index) => <g key={start}>
          <rect className="aac-au" data-selected={index === selectedUnit} x={x(start) + 1} y="88" width={x(hop) - x(0) - 2} height="24" />
          <text x={x(start) + 8} y="104">AU {index + 1}</text>
        </g>)}
      </g>
      <g data-emphasis={stage === 3}>
        <text x="4" y="145">Decoded PCM</text>
        {[
          { start: 0, end: Number(trace.presentationStart), style: 'aac-trim' },
          { start: Number(trace.presentationStart), end: Number(trace.presentationEnd), style: 'aac-pcm' },
          { start: Number(trace.presentationEnd), end: unitsEnd, style: 'aac-trim' },
        ].map(({ start, end, style }) => <rect key={start} className={style} x={x(start)} y="131" width={x(end) - x(start)} height="17" />)}
        {starts.slice(1).map((start) => <path key={start} className="aac-division" d={`M${x(start)},131v17`} />)}
      </g>
      <g data-emphasis={stage === 4}>
        <text x="4" y="187">Retained PCM</text>
        <rect className="aac-pcm" x={x(Number(trim.start))} y="172" width={x(Number(trim.end)) - x(Number(trim.start))} height="17" />
      </g>
      {[-hop, ...starts, unitsEnd].map((start) => <text key={start} x={x(start)} y="221" textAnchor="middle">{start}</text>)}
    </svg>
  </div>
}

export function AacOverlapTrace() {
  const [stage, setStage] = useState(0)
  const [unit, setUnit] = useState(0)
  const [policy, setPolicy] = useState<keyof typeof trimPolicies>('full')
  const trim = trimPolicies[policy]
  const retained = trim.end - trim.start
  const hop = Number(unitFrames)
  return <div className="audio-lab aac-lab">
    <AudioTraceControls position={stage} count={stages.length} onSelect={setStage} onReset={() => {
      setStage(0)
      setUnit(0)
      setPolicy('full')
    }} />
    <div className="aac-short-controls">
      <label>Trace access unit
        <select value={unit} onChange={(event) => setUnit(Number(event.target.value))}>
          {starts.map((start, index) => <option key={start} value={index}>AU {index + 1}</option>)}
        </select>
      </label>
      <label>Presentation policy
        <select value={policy} onChange={(event) => setPolicy(event.target.value as keyof typeof trimPolicies)}>
          {Object.entries(trimPolicies).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <OverlapPlot stage={stage} selectedUnit={unit} trim={trim} />
    <ul className="audio-legend aac-legend">
      <li data-representation="pcm">PCM range</li>
      <li data-representation="encoded">Coded AU by time</li>
      <li className="aac-legend-trim">Priming and padding</li>
    </ul>
    <div aria-live="polite" className="aac-trace-readout">
      <h3>{stages[stage][0]}</h3>
      <p>{stages[stage][1]}</p>
      <p>Selected AU {unit + 1} covers decoded sample frames [{starts[unit]}, {starts[unit] + hop}). Its teaching window spans [{starts[unit] - hop}, {starts[unit] + hop}).</p>
      <p>Decoded PCM includes {trace.primingFrames.toString()} priming and {trace.paddingFrames.toString()} padding frames. This policy retains [{trim.start.toString()}, {trim.end.toString()}) in decoded coordinates,
        giving {retained.toString()} sample frames or {(Number(retained) / 48).toFixed(3)} ms when rebased to zero.</p>
    </div>
  </div>
}
