import { scaleLinear } from 'd3'
import { useEffect, useState } from 'react'
import { createBlobByteReader } from './boundedByteReader'
import { inspectFragmentContinuity, resolveMovieFragments } from './mp4FragmentModel'
import type { FragmentTrackInitialization, MovieFragment, ResolvedTrackFragment } from './mp4FragmentModel'
import { fragmentReadLimits, inspectMp4Fragments } from './mp4FragmentReader'
import type { FragmentInspection } from './mp4FragmentReader'

function integer(text: string) {
  if (!/^[+-]?\d{1,20}$/.test(text)) throw new RangeError('Use signed decimal integers of up to 20 digits')
  return BigInt(text)
}

function optionalField(text: string) {
  return text.trim() === '' ? undefined : integer(text)
}

const initialInputs = {
  tfdt: '96000', duration: '960', size: '160', trexDuration: '1024', trexSize: '180',
  runDuration: '1024', runSize: '192', composition: '-8', firstOffset: '240', secondOffset: '',
  base: '', moofRelative: true,
}

const editorFields = [
  ['tfdt', 'tfdt (ticks)'], ['trexDuration', 'trex default duration (ticks)'], ['trexSize', 'trex default size (B)'],
  ['duration', 'tfhd default duration (ticks)'], ['size', 'tfhd default size (B)'], ['runDuration', 'Sample 1 trun duration (ticks)'],
  ['runSize', 'Sample 1 trun size (B)'], ['composition', 'Sample 1 composition offset (ticks)'],
  ['base', 'tfhd absolute base (B)'], ['firstOffset', 'Run 1 signed data offset (B)'], ['secondOffset', 'Run 2 signed data offset (B)'],
] as const

function fragmentTimeline(track: ResolvedTrackFragment, selected: number) {
  const samples = track.runs.flatMap(run => run.samples)
  if (samples.length === 0) return null
  const origin = track.decodeTime
  const min = Math.min(...samples.map(sample => Number(sample.pts - origin)), 0)
  const max = Math.max(...samples.map(sample => Number(sample.pts + sample.duration - origin)), Number(track.decodeEnd - origin), min + 1)
  const x = scaleLinear([min, max], [82, 674])
  return (
    <figure>
      <figcaption>Blue shows decode intervals. Green shows composition intervals. The outlined sample is selected.</figcaption>
      <svg viewBox="0 0 690 97" role="img" aria-label="Sample decode and presentation intervals relative to fragment decode start">
        <text x="3" y="23">Decode</text><text x="3" y="51">Presentation</text>
        {samples.map((sample, index) => (
          <g key={index}>
            <rect className={index === selected ? 'decode selected' : 'decode'} x={x(Number(sample.dts - origin))} y={11} height={17} width={Math.max(1, x(Number(sample.dts + sample.duration - origin)) - x(Number(sample.dts - origin)) - 1)} />
            <rect className={index === selected ? 'presentation selected' : 'presentation'} x={x(Number(sample.pts - origin))} y={39} height={17} width={Math.max(1, x(Number(sample.pts + sample.duration - origin)) - x(Number(sample.pts - origin)) - 1)} />
          </g>
        ))}
        <path className="axis" d="M82 65H674" />
        {x.ticks(5).map(tick => <text key={tick} x={x(tick)} y="82" textAnchor="middle">{tick}</text>)}
        <text x="3" y="82">Relative ticks</text>
      </svg>
    </figure>
  )
}

function describeFragmentSample(track: ResolvedTrackFragment, selected: number) {
  const sample = track.runs.flatMap(run => run.samples)[selected]
  if (!sample) return <p>This track fragment contains zero samples.</p>
  const run = track.runs[sample.runIndex]
  return (
    <dl className="audio-timeline-details">
      <dt>Track {track.trackId} · run {sample.runIndex + 1} · sample {sample.sampleIndex + 1}</dt>
      <dd>Track clock {track.timescale?.toString() ?? 'unknown'} ticks/s · decode origin {track.decodeTime.toString()} ticks ({track.decodeSource})</dd>
      <dt>Derived timestamps</dt>
      <dd>DTS {sample.dts.toString()} · PTS {sample.pts.toString()} · duration {sample.duration.toString()} ticks ({sample.durationSource})</dd>
      <dt>Derived payload and description</dt>
      <dd>{sample.size.toString()} B ({sample.sizeSource}) · bytes [{sample.bytes.start.toString()}, {sample.bytes.end.toString()}) · description {sample.descriptionIndex ?? 'unknown'}{sample.descriptionSource && ` (${sample.descriptionSource})`}</dd>
      <dd>Base {track.baseDataOffset.toString()} ({track.baseSource}) · run starts at {run.start.toString()} ({run.addressSource})</dd>
    </dl>
  )
}

export function Mp4FragmentTimeline() {
  const [inputs, setInputs] = useState(initialInputs)
  const [selected, setSelected] = useState(0)
  let track: ResolvedTrackFragment | undefined
  let error: string | undefined
  try {
    const timescale = 48_000n
    const initialization = new Map<number, FragmentTrackInitialization>([[1, {
      timescale, handler: 'soun', initialDecodeTime: 0n,
      defaults: { duration: optionalField(inputs.trexDuration), size: optionalField(inputs.trexSize), descriptionIndex: 1 },
    }]])
    const fragment: MovieFragment = {
      offset: 1000n, sequence: 3,
      tracks: [{
        trackId: 1, baseDataOffset: optionalField(inputs.base), defaultBaseIsMoof: inputs.moofRelative,
        decodeTime: optionalField(inputs.tfdt),
        defaults: { duration: optionalField(inputs.duration), size: optionalField(inputs.size) },
        runs: [
          { dataOffset: optionalField(inputs.firstOffset), samples: [{ duration: optionalField(inputs.runDuration), size: optionalField(inputs.runSize), compositionOffset: optionalField(inputs.composition) }, {}] },
          { dataOffset: optionalField(inputs.secondOffset), samples: [{}, { compositionOffset: 12n }] },
        ],
      }],
    }
    track = resolveMovieFragments([fragment], initialization, [{ start: 1240n, end: 2400n }])[0].tracks[0]
  } catch (failure) {
    error = failure instanceof Error ? failure.message : 'Fragment resolution failed'
  }
  return (
    <div className="audio-timeline-lab">
      <p>Modeled 48 kHz track · moof at byte 1,000 · mdat payload [1,240, 2,400) · two runs. Clear an optional field to inherit. Set an absolute base of 1,300 and a run 1 offset of −60 to resolve the same address.</p>
      <fieldset>
        <legend>Fragment fields</legend>
        <div className="audio-timeline-controls">
          {editorFields.map(([name, label]) => (
            <label key={name}>{label}<input type="text" maxLength={21} value={inputs[name]} onChange={event => setInputs({ ...inputs, [name]: event.target.value })} /></label>
          ))}
          <label>default-base-is-moof<input type="checkbox" checked={inputs.moofRelative} onChange={event => setInputs({ ...inputs, moofRelative: event.target.checked })} /></label>
          <button type="button" onClick={() => { setInputs(initialInputs); setSelected(0) }}>Reset fragment</button>
          <label>Inspect sample<select value={selected} onChange={event => setSelected(Number(event.target.value))}>{[0, 1, 2, 3].map(index => <option key={index} value={index}>{index + 1}</option>)}</select></label>
        </div>
      </fieldset>
      {error && <output className="audio-timeline-fault">{error}</output>}
      {track && <>
        {fragmentTimeline(track, selected)}
        <div aria-live="polite" data-fragment-selection>{describeFragmentSample(track, selected)}</div>
      </>}
    </div>
  )
}

const continuityScenarios = {
  continuous: 'Continuous', gap: 'Gap', overlap: 'Overlap', duplicate: 'Duplicate', missing: 'Missing fragment',
  duration: 'Wrong duration', time: 'Wrong decode time', offset: 'Wrong data offset', discontinuity: 'Signaled discontinuity',
} as const

type Scenario = keyof typeof continuityScenarios

export function FragmentContinuityLab() {
  const [scenario, setScenario] = useState<Scenario>('continuous')
  const start = scenario === 'gap' ? 1280n : scenario === 'overlap' ? 768n : scenario === 'duplicate' ? 0n
    : scenario === 'missing' ? 2048n : scenario === 'time' ? 48_000n : scenario === 'discontinuity' ? 0n : 1024n
  const rows = inspectFragmentContinuity([
    { sequence: 1, trackId: 1, start: 0n, end: scenario === 'duration' ? 960n : 1024n },
    { sequence: scenario === 'duplicate' ? 1 : scenario === 'missing' ? 3 : 2, trackId: 1, start, end: start + 1024n, discontinuity: scenario === 'discontinuity' },
  ])
  const x = scaleLinear([0, Number(rows[1].end > rows[0].end ? rows[1].end : rows[0].end)], [50, 674])
  const byteStart = scenario === 'offset' ? 214n : 240n
  let byteCheck = 'Sample range fits the mdat payload'
  try {
    resolveMovieFragments([{ offset: 0n, sequence: 2, tracks: [{
      trackId: 1, decodeTime: start, defaults: { duration: 1024n, size: 40n },
      runs: [{ dataOffset: byteStart, samples: [{}] }],
    }] }], new Map(), [{ start: 240n, end: 280n }])
  } catch (failure) {
    if (!(failure instanceof RangeError)) throw failure
    byteCheck = failure.message
  }
  return (
    <div className="audio-timeline-lab">
      <div className="audio-timeline-controls"><label>Continuity scenario<select value={scenario} onChange={event => setScenario(event.target.value as Scenario)}>{Object.entries(continuityScenarios).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label></div>
      <figure>
        <figcaption>Decode spans in arrival order. Blue marks the first fragment. Green marks the next continuous span or the start of a new timeline. Red marks timing faults.</figcaption>
        <svg viewBox="0 0 690 76" role="img" aria-label="First and second fragment decode spans">
          {rows.map((row, index) => <g key={index}>
            <text x="5" y={23 + index * 27}>{index + 1}</text>
            <rect className={index === 0 ? 'decode' : row.delta === 0n ? 'presentation' : 'fault'} x={x(Number(row.start))} y={11 + index * 27} width={x(Number(row.end)) - x(Number(row.start))} height="17" />
          </g>)}
        </svg>
      </figure>
      <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Fragment continuity result">
        <table className="audio-timeline-table">
          <thead><tr><th>mfhd sequence</th><th>Expected DTS</th><th>Decode interval (ticks)</th><th>Δ ticks</th><th>Timing</th><th>Sequence</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}><td>{row.sequence}</td><td>{row.expectedStart?.toString() ?? '—'}</td><td>[{row.start.toString()}, {row.end.toString()})</td><td>{row.delta.toString()}</td><td>{row.timing}</td><td>{row.sequenceStatus}</td></tr>)}</tbody>
        </table>
      </div>
      <output>{byteCheck}</output>
      <p>Sequence and decode-time checks answer different questions. Sequence gaps need the expected track membership of the delivery sequence. The discontinuity here explicitly starts a new origin.</p>
    </div>
  )
}

type ReadState = { result: FragmentInspection } | { error: string }

export function LocalMp4Fragments() {
  const [media, setMedia] = useState<File>()
  const [init, setInit] = useState<File>()
  const [state, setState] = useState<ReadState>()
  const [fragmentIndex, setFragmentIndex] = useState(0)
  const [trackIndex, setTrackIndex] = useState(0)
  const [selected, setSelected] = useState(0)
  useEffect(() => {
    if (!media) return
    const abort = new AbortController()
    const reader = createBlobByteReader(media, fragmentReadLimits, abort.signal)
    const initialization = init && createBlobByteReader(init, fragmentReadLimits, abort.signal)
    inspectMp4Fragments(reader, initialization).then(result => {
      if (!abort.signal.aborted) setState({ result })
    }).catch(error => {
      if (!abort.signal.aborted) setState({ error: error instanceof Error ? error.message : 'Unable to inspect fragments' })
    })
    return () => abort.abort()
  }, [media, init])
  function resetSelection() {
    setState(undefined)
    setFragmentIndex(0)
    setTrackIndex(0)
    setSelected(0)
  }
  const result = state && 'result' in state ? state.result : undefined
  const fragment = result?.fragments[fragmentIndex]
  const track = result?.resolved[fragmentIndex]?.tracks[trackIndex]
  const sampleCount = track?.runs.reduce((total, run) => total + run.samples.length, 0) ?? 0
  return (
    <div className="audio-timeline-lab">
      <div className="audio-timeline-controls">
        <label>Local fragmented media<input type="file" accept=".mp4,.m4a,.m4s,.cmfa,.cmfv" onChange={event => { resetSelection(); setMedia(event.target.files?.[0]); event.target.value = '' }} /></label>
        <label>Matching initialization (optional)<input type="file" accept=".mp4,.m4a,.m4s" onChange={event => { resetSelection(); setInit(event.target.files?.[0]); event.target.value = '' }} /></label>
        {init && <button type="button" onClick={() => { resetSelection(); setInit(undefined) }}>Remove initialization</button>}
      </div>
      <output aria-live="polite">
        {init && `Init: ${init.name}. `}
        {media && !state && `Reading ${media.name}…`}
        {state && 'error' in state && state.error}
        {result && `${media?.name} · ${result.fragments.length} movie fragments · ${result.tracks.size} initialized tracks · ${result.bytesRequested} B read`}
      </output>
      {result && <>
        <details><summary>Parsed box tree</summary><pre>{formatBoxTree(result.boxes).join('\n')}</pre></details>
        {result.resolutionError && <p role="status" className="audio-timeline-fault">{result.resolutionError}</p>}
        {fragment && <>
          <div className="audio-timeline-controls">
            <label>Movie fragment<select value={fragmentIndex} onChange={event => { setFragmentIndex(Number(event.target.value)); setTrackIndex(0); setSelected(0) }}>
              {result.fragments.map((item, index) => <option key={index} value={index}>{index + 1} · sequence {item.sequence} · byte {item.offset.toString()}</option>)}
            </select></label>
            {fragment.tracks.length > 0 && <label>Fragment track<select value={trackIndex} onChange={event => { setTrackIndex(Number(event.target.value)); setSelected(0) }}>
              {fragment.tracks.map((item, index) => <option key={index} value={index}>{item.trackId} · {result.tracks.get(item.trackId)?.handler ?? 'unknown handler'}</option>)}
            </select></label>}
          </div>
          {fragment.tracks[trackIndex] && <p>Parsed fields · <code>tfdt</code> {fragment.tracks[trackIndex].decodeTime?.toString() ?? 'absent'} · {fragment.tracks[trackIndex].runs.length} runs</p>}
        </>}
        {track && <>
          {sampleCount > 0 && <div className="audio-timeline-controls">
            <button type="button" disabled={selected === 0} onClick={() => setSelected(selected - 1)}>Previous sample</button>
            <label>Local sample {selected + 1} of {sampleCount}<input type="range" min="0" max={sampleCount - 1} value={selected} onChange={event => setSelected(Number(event.target.value))} /></label>
            <button type="button" disabled={selected === sampleCount - 1} onClick={() => setSelected(selected + 1)}>Next sample</button>
          </div>}
          <div aria-live="polite" data-local-fragment-selection>{describeFragmentSample(track, selected)}</div>
        </>}
      </>}
    </div>
  )
}

function formatBoxTree(boxes: FragmentInspection['boxes'], indent = ''): string[] {
  return boxes.flatMap(box => [
    `${indent}${box.type} [${box.start}, ${box.end})`,
    ...formatBoxTree(box.children, indent + '  '),
  ])
}
