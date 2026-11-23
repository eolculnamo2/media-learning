import { scalePoint } from 'd3'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { formatDecimal, formatFraction, ticksToSeconds } from '../../data/exactRational'
import { AudioTraceControls } from './AudioTraceControls'
import { processingNodes, processingPresets, processingTrace } from './audioProcessingModel'
import type { ProcessingItem, ProcessingPreset } from './audioProcessingModel'

const presetIds = Object.keys(processingPresets) as ProcessingPreset[]
const defaultPreset: ProcessingPreset = 'transcode'
const spacing = 132

function describeTiming(timing: Extract<ProcessingItem, { timing: unknown }>['timing']) {
  const seconds = formatDecimal(ticksToSeconds(timing.duration, timing.base), 6)
  return <>
    <div>Time base {formatFraction(timing.base)} s/tick · PTS {String(timing.pts)}{timing.dts === undefined ? '' : ` · DTS ${timing.dts}`}</div>
    <div>Duration {String(timing.duration)} ticks · {seconds} s</div>
  </>
}

function itemRepresentation(item: ProcessingItem) {
  return item.kind === 'video' ? 'pcm' : item.kind
}

function ItemDetails({ item }: { item: Exclude<ProcessingItem, { kind: 'packaged' }> }) {
  const sound = item.kind === 'pcm' ? item : item.kind === 'encoded' ? item.audio : undefined
  return <div className="audio-processing-item" data-representation={itemRepresentation(item)}>
    <strong>{item.tag} · {item.kind === 'encoded' ? `${item.codec} packet` : item.kind === 'video' ? `Raw video · ${item.format}` : `PCM · ${item.format}`}</strong>
    {sound && <div>{sound.rate.toLocaleString('en-US')} Hz · {sound.layout.length} {sound.layout.length === 1 ? 'channel' : 'channels'} · {sound.layout.join(' / ')}</div>}
    {describeTiming(item.timing)}
    <div>{item.kind === 'pcm' && `${item.frames} sample frames · `}{String(item.bytes)} {item.kind === 'encoded' ? 'modeled payload bytes' : 'payload bytes'}</div>
    {item.kind === 'pcm' && <div>Tagged frame · {item.values.map((value, index) => `${item.layout[index]} ${Number(value.toFixed(5))}`).join(' / ')}</div>}
  </div>
}

function ItemList({ items, empty }: { items: readonly ProcessingItem[]; empty: string }) {
  if (!items.length) return <p>{empty}</p>
  return <ul className="audio-processing-items">
    {items.map((item, index) => <li key={index}>
      {item.kind === 'packaged' ? <div className="audio-processing-item" data-representation="packaged">
        <strong>{item.format} container</strong>
        <div>{item.note}</div>
        <details>
          <summary>Inspect {item.items.length} contained {item.items.length === 1 ? 'item' : 'items'}</summary>
          {item.items.map((child, childIndex) => <ItemDetails key={childIndex} item={child} />)}
        </details>
      </div> : <ItemDetails item={item} />}
    </li>)}
  </ul>
}

function stepRepresentation(step: ReturnType<typeof processingTrace>[number]) {
  const representative = step.output[0] ?? step.input[0]
  return representative ? itemRepresentation(representative) : step.node === 'decode' || step.node === 'encode' ? 'encoded' : 'pcm'
}

export function AudioProcessingExplorer() {
  const [preset, setPreset] = useState<ProcessingPreset>(defaultPreset)
  const [position, setPosition] = useState(0)
  const steps = useMemo(() => processingTrace(preset), [preset])
  const step = steps[position]
  const labId = useId()
  const arrowId = `${labId}-arrow`
  const scrollRef = useRef<HTMLDivElement>(null)
  const stepButtons = useRef<(HTMLButtonElement | null)[]>([])
  const width = spacing * steps.length
  const x = scalePoint<number>().domain(steps.map((_, index) => index)).range([0, width]).padding(0.5)
  const [, domain, ownership] = processingNodes[step.node]

  useEffect(() => {
    const scroll = scrollRef.current
    const button = stepButtons.current[position]
    if (!scroll || !button) return
    const left = button.offsetLeft - button.offsetWidth / 2
    const right = left + button.offsetWidth
    if (left < scroll.scrollLeft) scroll.scrollLeft = left - 8
    if (right > scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = right + 8 - scroll.clientWidth
  }, [position, preset])

  function choosePreset(next: ProcessingPreset) {
    setPreset(next)
    setPosition(0)
  }

  return <div className="audio-lab audio-processing-lab">
    <div className="audio-lab-header">
      <label htmlFor={`${labId}-preset`}>Pipeline preset</label>
      <select id={`${labId}-preset`} value={preset} onChange={event => choosePreset(event.target.value as ProcessingPreset)}>
        {presetIds.map(id => <option key={id} value={id}>{processingPresets[id].label}</option>)}
      </select>
      <p className="audio-metadata">{processingPresets[preset].describe} PCM values and codec behavior are modeled.</p>
    </div>
    <div className="audio-chain-scroll" ref={scrollRef} role="region" aria-label="Pipeline events">
      <div className="audio-processing-chain" style={{ width }}>
        <svg className="audio-processing-links" width={width} height={107} aria-hidden="true">
          <defs><marker id={arrowId} viewBox="0 0 10 10" refX={8} refY={5} markerWidth={5} markerHeight={5} orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker></defs>
          {steps.flatMap((event, index) => event.from.map(source => {
            const start = x(source)!
            const end = x(index)!
            const adjacent = index === source + 1
            const d = adjacent ? `M${start + 55},78 H${end - 56}` : `M${start},51 C${start},4 ${end},4 ${end},51`
            return <path key={`${source}-${index}`} d={d} fill="none" stroke="currentColor" markerEnd={`url(#${arrowId})`} className={index === position || source === position ? 'active' : ''} />
          }))}
        </svg>
        {steps.map((event, index) => <button key={index} type="button" ref={button => { stepButtons.current[index] = button }}
          className="audio-stage" data-representation={stepRepresentation(event)} style={{ left: x(index) }}
          aria-pressed={index === position} onClick={() => setPosition(index)}>
          <span>{index + 1}. {processingNodes[event.node][0]}</span>
        </button>)}
      </div>
    </div>
    <ul className="audio-legend" aria-label="Representations">
      <li data-representation="pcm">Raw media</li><li data-representation="encoded">Codec packets</li><li data-representation="packaged">Container</li>
    </ul>
    <AudioTraceControls position={position} count={steps.length} onSelect={setPosition} onReset={() => setPosition(0)} />
    <div className="audio-stage-readout">
      <p className="audio-stage-title" data-representation={stepRepresentation(step)} aria-live="polite">
        Step {position + 1} of {steps.length} · {domain}<br /><strong>{step.event}</strong>
      </p>
      <dl className="audio-processing-state">
        <div><dt>State</dt><dd>{step.state}</dd></div>
        <div><dt>Buffering</dt><dd>{step.buffer ? <>
          {String(step.buffer.before)} → {String(step.buffer.after)} {step.buffer.unit}
          {step.buffer.capacity === undefined ? '' : ` · model bound ${step.buffer.capacity}`}
        </> : 'The trace does not count retained units at this event.'}</dd></div>
        <div><dt>Ownership</dt><dd>{ownership}</dd></div>
        <div><dt>Latency</dt><dd>{step.latency}</dd></div>
        {!!step.from.length && <div><dt>Upstream steps</dt><dd>
          {step.from.map(source => <button type="button" key={source} onClick={() => {
            setPosition(source)
            stepButtons.current[source]?.focus({ preventScroll: true })
          }}>{source + 1}. {processingNodes[steps[source].node][0]}</button>)}
        </dd></div>}
      </dl>
      <div className="audio-processing-boundaries">
        <div><h3>Input</h3><ItemList items={step.input} empty={step.buffer && step.buffer.before > 0n ? 'End of input. Consume previously retained data.' : 'No upstream item enters at this step.'} /></div>
        <div><h3>Output</h3><ItemList items={step.output} empty="No new item leaves at this step." /></div>
      </div>
    </div>
  </div>
}
