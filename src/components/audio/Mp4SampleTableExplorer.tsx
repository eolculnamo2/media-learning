import { useState } from 'react'
import { scaleLinear } from 'd3'
import { formatDecimal, formatFraction, rational } from '../../data/exactRational'
import { AudioSection } from '../../pages/audio/AudioSection'
import { AudioTraceControls } from './AudioTraceControls'
import { buildMp4SampleIndex } from './mp4SampleTable'
import { mp4SampleExamples } from './mp4SampleExamples'

const examples = mp4SampleExamples.map((example) => ({ ...example, index: buildMp4SampleIndex(example.tables) }))
type Example = typeof examples[number]
type Sample = ReturnType<Example['index']['sample']>

const count = new Intl.NumberFormat('en-US')
const display = (value: number | bigint) => count.format(value)
const range = ({ start, end }: { start: bigint; end: bigint }) => `[${display(start)}, ${display(end)})`
const stages = ['Chunk and description', 'Size and file address', 'Decode and composition time', 'Movie presentation', 'Packet submission'] as const

function renderSampleByteChart(example: Example, sample: Sample) {
  const first = Math.max(sample.chunkFirstSample, sample.sample - 4)
  const last = Math.min(sample.chunkFirstSample + sample.samplesPerChunk - 1, sample.sample + 4)
  const samples = Array.from({ length: last - first + 1 }, (_, i) => example.index.sample(first + i))
  const origin = samples[0].byteRange.start
  const width = samples[samples.length - 1].byteRange.end - origin
  const x = scaleLinear([0, Number(width)], [8, 592])
  return <>
    <h3>Bytes within chunk {display(sample.chunk)}</h3>
    <p>Showing samples {display(first)}–{display(last)} within the selected chunk. Compare the byte widths and use the buttons to inspect a neighboring sample.</p>
    <svg viewBox="0 0 600 57" aria-hidden="true" className="audio-mp4-bytes">
      {samples.map(({ sample: id, byteRange, size }) => {
        const start = x(Number(byteRange.start - origin))
        const end = x(Number(byteRange.end - origin))
        return <g key={id} className={id === sample.sample ? 'audio-mp4-current' : undefined}>
          <rect x={start} y={4} width={Math.max(0, end - start - 1)} height={21} rx={2} />
          <text x={(start + end) / 2} y={46} textAnchor="middle">{display(size)}</text>
        </g>
      })}
    </svg>
    <ul className="audio-mp4-legend">
      <li><span className="audio-mp4-key-selected" />Selected sample</li>
      <li><span className="audio-mp4-key-payload" />Neighboring payload · labels in B</li>
    </ul>
  </>
}

function renderTimingChart(example: Example, sample: Sample) {
  const { mediaTimescale, movieTimescale } = example.tables
  const movieToMedia = (t: { numerator: bigint; denominator: bigint }) =>
    Number(t.numerator * BigInt(mediaTimescale)) / Number(t.denominator * BigInt(movieTimescale))
  const intervals = [
    { label: 'DTS', start: Number(sample.dts), end: Number(sample.dts + sample.duration), y: 24, className: 'audio-mp4-decode' },
    { label: 'PTS', start: Number(sample.pts), end: Number(sample.pts + sample.duration), y: 48, className: 'audio-mp4-compose' },
    ...sample.presentation.map(({ start, end }) => ({ label: 'Movie', start: movieToMedia(start), end: movieToMedia(end), y: 72, className: 'audio-mp4-present' })),
  ]
  const min = Math.min(...intervals.map(({ start }) => start))
  const max = Math.max(...intervals.map(({ end }) => end))
  const x = scaleLinear([min, max], [108, 590])
  return <svg viewBox="0 0 600 99" aria-hidden="true" className="audio-mp4-timing">
    <text x={8} y={28}>DTS</text><text x={8} y={52}>PTS</text><text x={8} y={76}>Movie</text>
    {[24, 48, 72].map((y) => <line key={y} x1={108} x2={590} y1={y} y2={y} />)}
    {intervals.map(({ label, start, end, y, className }, i) =>
      <rect key={`${label}-${i}`} className={className} x={x(start)} y={y - 6} width={Math.max(1, x(end) - x(start))} height={12} rx={2} />)}
  </svg>
}

function renderTraceReadout(stage: number, sample: Sample, example: Example, seek: boolean) {
  const { index, tables, prerollPackets } = example
  const { description } = sample
  const lastSync = index.previousSync(sample.sample)
  const firstPacket = lastSync === null ? null : Math.max(1, lastSync - prerollPackets)
  const activeRun = tables.stsc[sample.chunkRun - 1]
  const rowEnd = (tables.stsc[sample.chunkRun]?.firstChunk ?? tables.chunkOffsets.entries.length + 1) - 1
  const sizeSource = 'commonSize' in tables.sizes ? 'stsz common size'
    : tables.sizes.kind === 'stz2' ? `stz2 ${tables.sizes.fieldSize}-bit entry`
      : 'stsz per-sample entry'
  switch (stage) {
    case 0:
      return <>
        <p><code>stsc</code> row {sample.chunkRun} covers chunks {display(activeRun.firstChunk)}–{display(rowEnd)} with {display(sample.samplesPerChunk)} samples per chunk. Chunk {display(sample.chunk)} starts with sample {display(sample.chunkFirstSample)}. The selected sample is number {sample.sample - sample.chunkFirstSample + 1} within it.</p>
        <p>Read <code>stsd</code> entry {sample.descriptionIndex} (<code>{description.format}</code>) and <code>dref</code> entry {description.dataReferenceIndex} ({sample.dataReference.selfContained ? 'same file' : 'external'}). {description.configBox} supplies <code>{description.config}</code>. {description.summary}.</p>
      </>
    case 1:
      return <>
        <p><code>{tables.chunkOffsets.kind}</code> entry {display(sample.chunk)} gives the chunk address of {display(sample.chunkOffset)} B. The preceding samples in the chunk occupy {display(sample.relativeOffset)} B. Add that byte count, then take {display(sample.size)} B from the <code>{sizeSource}</code>.</p>
        <p><code>mdat</code> sample byte range <strong>{range(sample.byteRange)} B</strong>. The right endpoint is exclusive.</p>
      </>
    case 2:
      return <>
        <p><code>stts</code> row {sample.decodeRun} supplies the {display(sample.duration)}-tick duration. Summing preceding deltas gives DTS <strong>{display(sample.dts)}</strong>. {sample.compositionRun === null ? 'Absent ctts implies a zero offset.' : `ctts v${tables.ctts?.version}, row ${sample.compositionRun}, adds ${display(sample.compositionOffset)} ticks.`} PTS is <strong>{display(sample.pts)}</strong>, in media ticks.</p>
        <p>At {display(tables.mediaTimescale)} media ticks/s, the sample duration is {formatFraction(rational(sample.duration, BigInt(tables.mediaTimescale)))} s (≈ {formatDecimal(rational(sample.duration * 1000n, BigInt(tables.mediaTimescale)), 4)} ms). Summing all decode deltas gives {display(index.mediaDuration)} media ticks.</p>
      </>
    case 3:
      return <>
        {sample.presentation.length ? sample.presentation.map(({ edit, start, end, mediaStart, mediaEnd }) =>
          <p key={edit ?? 0}>{edit === null ? 'The implicit edit' : `elst row ${edit}`} maps the media interval [{formatFraction(mediaStart)}, {formatFraction(mediaEnd)}) to <strong>[{formatFraction(start)}, {formatFraction(end)}) movie ticks</strong> at {display(tables.movieTimescale)} ticks/s.</p>
        ) : <p>This sample has no presented interval in the modeled edit mapping. Its encoded bytes may still be needed for decoder warm-up.</p>}
        <p>The edit mapping gives a track duration of {formatFraction(index.trackDuration)} movie ticks. The plot aligns clocks in common time units and shows the nominal packet and clipped presentation spans.</p>
        {renderTimingChart(example, sample)}
      </>
    case 4:
      return <>
        {seek ? firstPacket === null
          ? <p>The <code>stss</code> table offers no preceding sync point for this target.</p>
          : <p>After seeking to sample {display(sample.sample)}, reset decoder state and start submitting at sample <strong>{display(firstPacket)}</strong> in decode order. {prerollPackets > 0 ? `The roll group requests ${prerollPackets} earlier packets when available. Suppress their output before the seek target.` : 'Start at the nearest preceding indexed sync sample and apply the presentation boundary.'}</p>
          : <p>Continue in sample order with <code>stsd</code> entry {sample.descriptionIndex}. If the description changes, apply the new decoder configuration at the chunk boundary according to the decoder API.</p>}
        {seek && firstPacket !== null && firstPacket < sample.sample &&
          <p>First read after reset uses file bytes {range(index.sample(firstPacket).byteRange)}. Continue through sample {display(sample.sample)} before exposing output at its presentation boundary.</p>}
        <p>Submit the target sample’s {display(sample.size)} B from {range(sample.byteRange)} with its media timestamps and {display(sample.duration)}-tick duration. Audio output follows decoder priming, seek recovery and the edit mapping.</p>
      </>
  }
}

export function Mp4SampleTableExplorer() {
  const [exampleIndex, setExampleIndex] = useState(0)
  const [sampleText, setSampleText] = useState(String(examples[0].initialSample))
  const [stage, setStage] = useState(0)
  const [seek, setSeek] = useState(false)
  const example = examples[exampleIndex]
  const ordinal = /^\d{1,10}$/.test(sampleText) ? Number(sampleText) : 0
  const valid = ordinal >= 1 && ordinal <= example.index.sampleCount
  const sample = valid ? example.index.sample(ordinal) : null
  function selectSample(value: string) {
    setSampleText(value)
    setStage(0)
  }
  return <>
    <AudioSection id="sample-table-explorer" title="Look up a sample in the flat MP4 tables">
      <p>Choose a track and a one-based sample number. The graph isolates nearby payload bytes within a single chunk. Absolute offsets, time and sizes come from the input tables. Encoded payloads are represented as byte ranges.</p>
      <div className="audio-mp4-lab">
        <div className="audio-mp4-controls">
          <label>Example track
            <select value={exampleIndex} onChange={(event) => {
              const next = Number(event.target.value)
              setExampleIndex(next)
              selectSample(String(examples[next].initialSample))
              setSeek(false)
            }}>
              {examples.map(({ id, name }, i) => <option key={id} value={i}>{name}</option>)}
            </select>
          </label>
          <label>Sample number
            <input type="text" inputMode="numeric" value={sampleText} onChange={(event) => selectSample(event.target.value)}
              aria-invalid={!valid} aria-describedby="mp4-sample-bounds" />
          </label>
        </div>
        <p>{example.provenance} {example.source && <a href={example.source.href}>{example.source.title}</a>}</p>
        <p id="mp4-sample-bounds" role="status">{valid ? `Samples 1–${display(example.index.sampleCount)}` : `Enter a sample number from 1 to ${display(example.index.sampleCount)}.`}</p>
        <div className="audio-mp4-buttons" role="group" aria-label="Sample selection">
          <button type="button" disabled={!sample || ordinal === 1} onClick={() => selectSample(String(ordinal - 1))}>Previous sample</button>
          <button type="button" disabled={!sample || ordinal === example.index.sampleCount} onClick={() => selectSample(String(ordinal + 1))}>Next sample</button>
          <button type="button" onClick={() => selectSample(String(example.initialSample))}>Sample {display(example.initialSample)}</button>
        </div>
        {sample && <>
          {renderSampleByteChart(example, sample)}
          <dl className="audio-mp4-facts" aria-live="polite">
            <div><dt>Sample / chunk</dt><dd>{display(sample.sample)} / {display(sample.chunk)}</dd></div>
            <div><dt>Sample description</dt><dd>{sample.descriptionIndex} · <code>{sample.description.format}</code></dd></div>
            <div><dt>Derived file bytes</dt><dd>{range(sample.byteRange)} · {display(sample.size)} B</dd></div>
            <div><dt>Derived DTS / PTS</dt><dd>{display(sample.dts)} / {display(sample.pts)} media ticks</dd></div>
          </dl>
        </>}
      </div>
    </AudioSection>

    <AudioSection id="demux-trace" title="Step through demuxing and seeking">
      <p>Step through the table lookups for the current sample. Switch to Seek to see where a demuxer would begin reading after a decoder reset. The Opus example applies its published roll group.</p>
      <div className="audio-mp4-lab">
        <fieldset className="audio-mp4-mode">
          <legend>Read mode</legend>
          <label><input type="radio" name="mp4-read-mode" checked={!seek} onChange={() => setSeek(false)} /> Sequential</label>
          <label><input type="radio" name="mp4-read-mode" checked={seek} onChange={() => { setSeek(true); setStage(stages.length - 1) }} /> Seek</label>
        </fieldset>
        <AudioTraceControls position={stage} count={stages.length} onSelect={setStage} onReset={() => { setStage(0); setSeek(false) }} />
        <div className="audio-mp4-stage-buttons" role="group" aria-label="Trace stage">
          {stages.map((title, i) => <button key={title} type="button" aria-pressed={stage === i} onClick={() => setStage(i)}>{title}</button>)}
        </div>
        <div className="audio-mp4-stage" aria-live="polite">
          <h3>{stages[stage]}</h3>
          {sample ? renderTraceReadout(stage, sample, example, seek) : <p>Select a valid sample number to continue the trace.</p>}
        </div>
      </div>
    </AudioSection>
  </>
}
