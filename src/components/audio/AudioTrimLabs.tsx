import { useState } from 'react'
import { scaleLinear } from 'd3'
import { formatFraction, rational } from '../../data/exactRational'
import { clipTrimPolicies, concatenateTrimmedClips, fixedUnitTrimTimeline } from './audioTrimModel'
import type { ClipTrimPolicy, PcmFrameRange } from './audioTrimModel'

const presets = {
  quicktime: { label: 'Apple AAC example', input: '5389', priming: '2112', unit: '1024', rate: '48000' },
  mp4: { label: 'AAC in the M4A fixture', input: '3840', priming: '1024', unit: '1024', rate: '48000' },
  opus: { label: 'Opus in the Ogg fixture', input: '3600', priming: '312', unit: '960', rate: '48000' },
} as const

const policies = Object.keys(clipTrimPolicies) as ClipTrimPolicy[]
const rangeText = ({ start, end }: PcmFrameRange) => `[${start}, ${end})`
const milliseconds = (frames: bigint, rate: bigint) => formatFraction(rational(frames * 1000n, rate))

function TrimLegend({ encoded = false }: { encoded?: boolean }) {
  return <ul className="audio-trim-legend" aria-label="Timeline legend">
    <li className="program">Source PCM</li>
    <li className="lead">Priming</li>
    <li className="tail">Final padding</li>
    {encoded && <li className="encoded">Coded units by time</li>}
  </ul>
}

function fixedUnitPlot(timeline: ReturnType<typeof fixedUnitTrimTimeline>, framesPerUnit: bigint, selected: bigint, detail: boolean) {
  const { accessUnits, decodedFrames, intended } = timeline
  const firstUnit = selected > 2n ? selected - 2n : 0n
  const lastUnit = firstUnit + 6n < accessUnits ? firstUnit + 6n : accessUnits
  const plotStart = detail ? firstUnit * framesPerUnit : 0n
  const plotEnd = detail ? lastUnit * framesPerUnit : decodedFrames
  const x = scaleLinear().domain([Number(plotStart), Number(plotEnd || 1n)]).range([127, 655]).clamp(true)
  const bar = (start: bigint, end: bigint, y: number, kind: string) => {
    const left = x(Number(start))
    const width = x(Number(end)) - left
    return width > 0 && <rect className={kind} x={left} y={y} width={width} height={15} />
  }
  const unitStart = selected * framesPerUnit
  const tickCount = Math.min(5, Number(plotEnd - plotStart))
  return <svg viewBox="0 0 692 170" role="img" aria-label="Aligned source, coded, decoded and retained timeline in PCM sample frames">
    <text x="4" y="25">Source aligned</text>
    <text x="4" y="53">Coded units</text>
    <text x="4" y="81">Decoded PCM</text>
    <text x="4" y="109">Retained PCM</text>
    {bar(intended.start, intended.end, 13, 'program')}
    {bar(plotStart, plotEnd, 41, 'encoded')}
    {Array.from({ length: Number(lastUnit - firstUnit) }, (_, index) => {
      const unit = firstUnit + BigInt(index)
      const boundary = x(Number(unit * framesPerUnit))
      return <line key={index} className="unit-boundary" x1={boundary} x2={boundary} y1="41" y2="56" />
    })}
    {accessUnits > 0n && bar(unitStart, unitStart + framesPerUnit, 41, 'encoded selected')}
    {bar(0n, intended.start, 69, 'lead')}
    {bar(intended.start, intended.end, 69, 'program')}
    {bar(intended.end, decodedFrames, 69, 'tail')}
    {bar(intended.start, intended.end, 97, 'program')}
    <line className="axis" x1="127" x2="655" y1="133" y2="133" />
    {(tickCount ? x.ticks(tickCount) : [0]).map(tick => <g key={tick} transform={`translate(${x(tick)},133)`}>
      <line className="axis" y2="5" />
      <text y="19" textAnchor="middle">{tick.toLocaleString('en-US')}</text>
    </g>)}
    <text x="655" y="166" textAnchor="end">Decoded sample-frame position</text>
  </svg>
}

export function FixedUnitTrimLab() {
  const [settings, setSettings] = useState<Record<'input' | 'priming' | 'unit' | 'rate', string>>(presets.quicktime)
  const [selected, setSelected] = useState(0)
  const [detail, setDetail] = useState(false)
  const preset = Object.entries(presets).find(([, value]) => value.input === settings.input && value.priming === settings.priming && value.unit === settings.unit && value.rate === settings.rate)?.[0] ?? ''
  const integerFields = [
    ['input', 'Source PCM frames'], ['priming', 'Priming frames'], ['unit', 'Frames per coded unit'],
  ] as const
  const valid = integerFields.every(([key]) => /^\d{1,7}$/.test(settings[key])) && Number(settings.unit) > 0
  const frameCount = valid ? BigInt(settings.unit) : 1n
  const timeline = valid ? fixedUnitTrimTimeline(BigInt(settings.input), BigInt(settings.priming), frameCount) : null
  const unitCount = Number(timeline?.accessUnits ?? 0)
  const unit = Math.min(selected, Math.max(0, unitCount - 1))
  const start = BigInt(unit) * frameCount
  const end = start + frameCount
  const clippedStart = timeline && timeline.intended.start > start ? timeline.intended.start : start
  const clippedEnd = timeline && timeline.intended.end < end ? timeline.intended.end : end
  return <div className="audio-timeline-lab audio-trim-lab">
    <div className="audio-timeline-controls">
      <label>Example <select id="trim-example" value={preset} onChange={(event) => {
        setSettings(presets[event.target.value as keyof typeof presets])
        setSelected(0)
      }}>
        <option value="" disabled>Custom</option>
        {Object.entries(presets).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
      </select></label>
      {integerFields.map(([key, label]) => <label key={key}>{label}<input id={`trim-${key}`} inputMode="numeric" maxLength={7} value={settings[key]} onChange={(event) => {
        setSettings({ ...settings, [key]: event.target.value })
        setSelected(0)
      }} /></label>)}
      <label>PCM rate <select value={settings.rate} onChange={(event) => setSettings({ ...settings, rate: event.target.value })}>
        <option value="44100">44,100 Hz</option><option value="48000">48,000 Hz</option><option value="96000">96,000 Hz</option>
      </select></label>
    </div>
    {timeline ? <>
      <div className="audio-timeline-controls">
        <label>Inspect coded unit <input id="trim-unit-selection" type="number" min={1} max={Math.max(1, unitCount)} step={1} value={unitCount ? unit + 1 : ''} disabled={!unitCount} onChange={(event) => {
          const value = event.target.valueAsNumber
          if (Number.isSafeInteger(value)) setSelected(Math.max(0, Math.min(value - 1, unitCount - 1)))
        }} /></label>
        <label className="audio-trim-checkbox"><input id="trim-unit-detail" type="checkbox" checked={detail} onChange={(event) => setDetail(event.target.checked)} /> Zoom near selected unit</label>
      </div>
      <figure>
        <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Scrollable fixed-unit timeline">
          {fixedUnitPlot(timeline, frameCount, BigInt(unit), detail)}
        </div>
        <TrimLegend encoded />
        <figcaption>Modeled frame ranges. The source starts at index 0 before alignment. The chart aligns it to the decoded grid and shows the retained range at those same coordinates.</figcaption>
      </figure>
      <output id="trim-unit-readout" className="audio-timeline-details" aria-live="polite">
        <p>{timeline.accessUnits.toString()} coded units produce {timeline.decodedFrames.toString()} decoded frames. Discard {timeline.frontDiscard.toString()} at the front and {timeline.endDiscard.toString()} at the end.</p>
        <p>Keep {rangeText(timeline.intended)} in decoded coordinates. Presentation reindexes it to {rangeText(timeline.presented)}, giving {timeline.presented.end.toString()} frames or {milliseconds(timeline.presented.end, BigInt(settings.rate))} ms.</p>
        <p>{unitCount ? <>Unit {unit + 1} decodes to {rangeText({ start, end })}. {clippedEnd > clippedStart ? <>It contributes {rangeText({ start: clippedStart - timeline.intended.start, end: clippedEnd - timeline.intended.start })} in presentation coordinates.</> : 'All of its output is discarded.'}</> : 'There are no coded units to inspect.'}</p>
      </output>
    </> : <p role="alert">Enter whole frame counts from 0 to 9,999,999 and a coded-unit size of at least 1 frame.</p>}
  </div>
}

const joinRate = 48000n
const joinUnit = 1024n
const joinPriming = 1024n

function concatenationPlot(results: ReturnType<typeof concatenateTrimmedClips>[], policy: ClipTrimPolicy) {
  const x = scaleLinear().domain([0, Number(results[0].presentedFrames)]).range([128, 655])
  const bar = (start: bigint, end: bigint, y: number, kind: string) => {
    const width = x(Number(end)) - x(Number(start))
    return width > 0 && <rect className={kind} x={x(Number(start))} y={y} width={width} height="18" />
  }
  return <svg viewBox="0 0 692 166" role="img" aria-label="Four playback timelines with clip joins and retained non-program frames">
    {results.map(({ placements, joins }, index) => {
      const y = 13 + index * 32
      const key = policies[index]
      const fileBoundary = placements[1].output.start
      const join = joins[0]
      return <g key={key} data-current={key === policy}>
        <text x="4" y={y + 13}>{clipTrimPolicies[key]}</text>
        {placements.map(({ output, program }, clip) => <g key={clip}>
          {bar(output.start, program.start, y, 'lead')}
          {bar(program.start, program.end, y, 'program')}
          {bar(program.end, output.end, y, 'tail')}
          {x(Number(program.end)) - x(Number(program.start)) > 16 && <text className="clip-letter" x={x(Number(program.start)) + 6} y={y + 13}>{clip === 0 ? 'A' : 'B'}</text>}
        </g>)}
        <line className="file-boundary" x1={x(Number(fileBoundary))} x2={x(Number(fileBoundary))} y1={y - 2} y2={y + 21} />
        {join.start !== join.end && <line className="join-gap" x1={x(Number(join.start))} x2={x(Number(join.end))} y1={y + 22} y2={y + 22} />}
      </g>
    })}
    <line className="axis" x1="128" x2="655" y1="143" y2="143" />
    {x.ticks(5).map(tick => <g key={tick} transform={`translate(${x(tick)},143)`}>
      <line className="axis" y2="5" />
      <text y="19" textAnchor="middle">{tick.toLocaleString('en-US')}</text>
    </g>)}
  </svg>
}

export function TrimConcatenationLab() {
  const [first, setFirst] = useState('2500')
  const [second, setSecond] = useState('3840')
  const [policy, setPolicy] = useState<ClipTrimPolicy>('none')
  const valid = [first, second].every(value => /^\d{1,5}$/.test(value) && Number(value) > 0)
  const clips = valid ? [first, second].map(value => fixedUnitTrimTimeline(BigInt(value), joinPriming, joinUnit)) : []
  const results = valid ? policies.map(key => concatenateTrimmedClips(clips, key)) : []
  const current = results[policies.indexOf(policy)]
  const gap = current?.joins[0]
  return <div className="audio-timeline-lab audio-trim-lab">
    <div className="audio-timeline-controls">
      <label>Clip A source frames<input id="trim-clip-a" inputMode="numeric" maxLength={5} value={first} onChange={(event) => setFirst(event.target.value)} /></label>
      <label>Clip B source frames<input id="trim-clip-b" inputMode="numeric" maxLength={5} value={second} onChange={(event) => setSecond(event.target.value)} /></label>
      <button type="button" onClick={() => { setFirst('2500'); setSecond('3840'); setPolicy('none') }}>Reset clips</button>
    </div>
    {current && gap ? <>
      <fieldset className="audio-trim-policies">
        <legend>Inspect a trim policy</legend>
        {policies.map(key => <label key={key}><input name="clip-trim-policy" type="radio" value={key} checked={policy === key} onChange={() => setPolicy(key)} /> {clipTrimPolicies[key]}</label>)}
      </fieldset>
      <figure>
        <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Scrollable clip join timelines">
          {concatenationPlot(results, policy)}
        </div>
        <TrimLegend />
        <figcaption>Playback positions in 48 kHz sample frames. The vertical marker splits clip A and clip B. The line beneath each join marks the frames between the two source spans. Those frames can contain decoder output at any level.</figcaption>
      </figure>
      <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Exact totals for all trim policies">
        <table className="audio-timeline-table" id="trim-policy-totals">
          <thead><tr><th>Policy</th><th>Playback frames</th><th>Extra frames</th><th>Join gap (frames)</th></tr></thead>
          <tbody>{results.map(({ presentedFrames, extraFrames, joins }, index) => <tr key={policies[index]} data-selected={policies[index] === policy}>
            <th scope="row">{clipTrimPolicies[policies[index]]}</th><td>{presentedFrames.toString()}</td><td>{extraFrames.toString()}</td><td>{(joins[0].end - joins[0].start).toString()}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <output id="trim-join-readout" className="audio-timeline-details" aria-live="polite">
        <p>{clipTrimPolicies[policy]} plays {current.presentedFrames.toString()} frames, including {current.intendedFrames.toString()} source frames. The join gap is {rangeText(gap)} ({(gap.end - gap.start).toString()} frames, {milliseconds(gap.end - gap.start, joinRate)} ms).</p>
        {current.placements.map(({ retained, program, output }, index) => <p key={index}>Clip {index === 0 ? 'A' : 'B'} retains decoded {rangeText(retained)}, mapped to playback {rangeText(output)}. Its source occupies playback {rangeText(program)}.</p>)}
      </output>
    </> : <p role="alert">Enter 1 to 99,999 source frames for each clip.</p>}
  </div>
}
