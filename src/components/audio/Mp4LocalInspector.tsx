import { scaleLinear } from 'd3'
import { useEffect, useRef, useState } from 'react'
import type { Rational } from '../../data/exactRational'
import { createBlobByteReader } from './boundedByteReader'
import type { BoundedByteReader } from './boundedByteReader'
import { mp4Hex } from './mp4BoxReader'
import { mp4LocalLimits, mp4PreviewLimits, previewMp4Sample, scanLocalMp4 } from './mp4LocalModel'
import type { Mp4TreeBox } from './mp4LocalModel'
import type { Mp4ByteRange } from './mp4SampleTable'

const names = { invalid: 'Invalid', truncated: 'Truncated', unsupported: 'Unsupported', limit: 'Scan limit' }
const rangeText = ({ start, end }: Mp4ByteRange) => `[${start}, ${end})`
const durationText = (duration: bigint | null) => duration === null ? 'unspecified' : `${duration} ticks`
const exactText = ({ numerator, denominator }: Rational) => denominator === 1n ? `${numerator}` : `${numerator}/${denominator}`
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

type ScanResult = Awaited<ReturnType<typeof scanLocalMp4>>
type Sample = Parameters<typeof previewMp4Sample>[1]
type Preview = Awaited<ReturnType<typeof previewMp4Sample>>

function boxTree(boxes: readonly Mp4TreeBox[]) {
  return <ul className="audio-mp4-local-box-list">{boxes.map((box) => {
    const label = <><code>{JSON.stringify(box.type)}</code> · {rangeText(box)} B · {box.sizeEncoding}</>
    return <li key={box.start.toString()}>{box.children.length > 0 ? <details open={box.depth === 0}>
      <summary>{label}</summary>{boxTree(box.children)}
    </details> : label}{box.userType && <span> · UUID {box.userType}</span>}</li>
  })}</ul>
}

function sampleBytePlot(sample: Sample, mdat: Mp4ByteRange) {
  const width = 620
  const atByte = scaleLinear().domain([0, Number(mdat.end - mdat.start)]).range([10, width - 10])
  const x = atByte(Number(sample.byteRange.start - mdat.start))
  const end = atByte(Number(sample.byteRange.end - mdat.start))
  return <figure className="audio-mp4-local-plot">
    <svg className="audio-mp4-bytes" viewBox={`0 0 ${width} 27`} role="img" aria-label={`Sample ${sample.sample} ${rangeText(sample.byteRange)} within mdat payload ${rangeText(mdat)}, byte offsets`}>
      <rect x={10} y={4} width={width - 20} height={19} rx={3} />
      <g className="audio-mp4-current"><rect x={x} y={4} width={end - x} height={19} /></g>
    </svg>
    <figcaption>Selected sample within <code>mdat</code> payload {rangeText(mdat)} B</figcaption>
  </figure>
}

function LocalFileInspection({ file }: { file: File }) {
  const [analysis, setAnalysis] = useState<{ result: ScanResult; previewReader: BoundedByteReader } | { error: string } | null>(null)
  const [selectedTrack, setSelectedTrack] = useState<number | null>(null)
  const [sampleInput, setSampleInput] = useState('1')
  const [previewRequest, setPreviewRequest] = useState<{ reader: BoundedByteReader; sample: Sample } | null>(null)
  const [previewOutcome, setPreviewOutcome] = useState<{ request: typeof previewRequest; result?: Preview; error?: string } | null>(null)

  useEffect(() => {
    const abort = new AbortController()
    async function inspect() {
      const reader = createBlobByteReader(file, mp4LocalLimits, abort.signal)
      const result = await scanLocalMp4(reader)
      const previewReader = createBlobByteReader(file, mp4PreviewLimits, abort.signal)
      if (!abort.signal.aborted) setAnalysis({ result, previewReader })
    }
    inspect().catch((error: unknown) => {
      if (!abort.signal.aborted) setAnalysis({ error: errorText(error) })
    })
    return () => abort.abort()
  }, [file])

  useEffect(() => {
    if (!previewRequest) return
    let current = true
    previewMp4Sample(previewRequest.reader, previewRequest.sample).then((result) => {
      if (current) setPreviewOutcome({ request: previewRequest, result })
    }).catch((error: unknown) => {
      if (current) setPreviewOutcome({ request: previewRequest, error: errorText(error) })
    })
    return () => { current = false }
  }, [previewRequest])

  if (!analysis) return <p role="status">{file.name} · Reading MP4 metadata…</p>
  if ('error' in analysis) return <p role="status">{file.name} · Read failed · {analysis.error}</p>
  const { result, previewReader } = analysis
  const audioTracks = result.tracks.filter(({ handler }) => handler === 'soun')
  const defaultTrack = audioTracks.findIndex(({ index }) => index && index.sampleCount > 0)
  const trackSelection = selectedTrack ?? Math.max(defaultTrack, 0)
  const track = audioTracks[trackSelection]
  const sampleCount = track?.index?.sampleCount ?? 0
  const number = Number(sampleInput)
  const sample = Number.isInteger(number) && number >= 1 && number <= sampleCount ? track.index?.sample(number) : undefined
  const { movie, brands } = result
  const tables = track?.tables
  const preview = previewRequest && previewOutcome?.request === previewRequest ? previewOutcome : null
  const mdat = sample?.dataReference.selfContained
    ? result.mdatPayloads.find(({ start, end }) => start <= sample.byteRange.start && sample.byteRange.end <= end)
    : undefined

  return <>
    <p role="status">{file.name} · {result.issue ? `${names[result.issue.status]} · ${result.issue.message}` : 'Metadata read'} · {result.bytesRequested.toLocaleString('en-US')} B requested</p>
    {result.notices.length > 0 && <ul>{result.notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>}
    {brands && <p><strong>Parsed file brands.</strong> <code>{JSON.stringify(brands.major)}</code> · minor version {brands.minor} · compatible {brands.compatible.map((brand) => JSON.stringify(brand)).join(', ') || 'none listed'}</p>}
    {movie && <p><strong>Parsed movie clock.</strong> <code>mvhd</code> v{movie.version} · {movie.timescale.toLocaleString('en-US')} ticks/s · {durationText(movie.duration)}</p>}
    {result.boxes.length > 0 && <details className="audio-mp4-stage">
      <summary>Parsed box tree and byte ranges</summary>{boxTree(result.boxes)}
    </details>}
    {result.tracks.length > 0 && <div>
      <h3>Parsed tracks</h3>
      <ul className="audio-mp4-local-tracks">{result.tracks.map(({ start, header, handler, issue }) => <li key={start.toString()}>
        {header ? `Track ${header.id}` : `Track at byte ${start}`} · <code>{handler ?? 'unknown'}</code> · {handler === 'soun' ? 'Audio' : 'Audio indexing skipped'}
        {issue && <> · {names[issue.status]} · {issue.message}</>}
      </li>)}</ul>
    </div>}
    {!audioTracks.length && !result.issue && <p>No audio tracks were found.</p>}
    {track && <>
      <div className="audio-mp4-controls">
        <label>Local audio track <select value={trackSelection} onChange={(event) => {
          setSelectedTrack(Number(event.target.value)); setSampleInput('1'); setPreviewRequest(null)
        }}>{audioTracks.map(({ start, header, descriptions }, index) => <option key={start.toString()} value={index}>
          Track {header?.id ?? `at byte ${start}`} · {descriptions?.map(({ format }) => format).join(', ') || 'soun'}
        </option>)}</select></label>
        {sampleCount > 0 && <label>Local sample number <input type="number" min={1} max={sampleCount} step={1} value={sampleInput} onChange={(event) => {
          setSampleInput(event.target.value); setPreviewRequest(null)
        }} /></label>}
      </div>
      {track.media && <p><strong>Parsed track clocks.</strong> <code>tkhd</code> v{track.header?.version} · {durationText(track.header?.duration ?? null)} on the movie clock. <code>mdhd</code> v{track.media.version} · {track.media.timescale.toLocaleString('en-US')} ticks/s · {durationText(track.media.duration)}. {track.balance !== undefined && <> <code>smhd</code> balance {track.balance}.</>}</p>}
      {track.notices.length > 0 && <ul>{track.notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>}
      {track.dataReferences?.length ? <p><strong>Parsed data references.</strong> {track.dataReferences.map(({ type, selfContained }, i) => `${i + 1} ${JSON.stringify(type)} (${selfContained ? 'self-contained' : 'external or unfamiliar'})`).join(', ')}</p> : null}
      {track.descriptions?.length ? <details className="audio-mp4-stage" open>
        <summary>Parsed sample descriptions</summary>
        {track.descriptions.map((entry, index) => <div className="audio-mp4-local-entry" key={index}>
          <p><strong>{index + 1} · <code>{entry.format}</code></strong> · data reference {entry.dataReferenceIndex}
            {entry.version !== null && <> · entry version field {entry.version}</>}
            {entry.entryChannels !== undefined && <> · entry fields {entry.entryChannels} channels, {entry.entrySampleSize} bits, {entry.entryRateHz} Hz</>}
          </p>
          {entry.config && <p><code>{entry.config.type}</code> · {entry.config.fields.join(' · ')} {entry.config.hex && <>· <code>{entry.config.hex}</code></>}</p>}
          {entry.notices.length > 0 && <ul>{entry.notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>}
        </div>)}
      </details> : null}
      {tables && <details className="audio-mp4-stage">
        <summary>Parsed sample tables</summary>
        <p><code>{tables.sizes.kind}</code> · {'commonSize' in tables.sizes ? `${tables.sizes.commonSize} B common size × ${tables.sizes.count} samples` : `${tables.sizes.sizes.length} sample sizes`}
          {tables.sizes.kind === 'stz2' && ` · ${tables.sizes.fieldSize}-bit fields`}. <code>{tables.chunkOffsets.kind}</code> · {tables.chunkOffsets.entries.length} chunks. <code>stsc</code> · {tables.stsc.length} runs. <code>stts</code> · {tables.stts.length} runs.</p>
        <p><code>ctts</code> · {tables.ctts ? `v${tables.ctts.version}, ${tables.ctts.runs.length} runs` : 'absent'}. <code>stss</code> · {tables.syncSamples ? `${tables.syncSamples.length} marked sync samples` : 'absent'}. <code>elst</code> · {tables.edits ? `v${tables.edits.version}, ${tables.edits.entries.length} entries` : 'absent'}.</p>
        {tables.edits?.entries.length ? <ol>{tables.edits.entries.map((edit, i) => <li key={i}>
          {edit.segmentDuration.toString()} movie ticks · {edit.mediaTime === -1n ? 'empty edit' : `media starts at ${edit.mediaTime} ticks`} · rate {edit.mediaRate}
        </li>)}</ol> : null}
      </details>}
      {track.index && <p><strong>Derived track timing.</strong> {sampleCount.toLocaleString('en-US')} indexed samples · {track.index.mediaDuration.toString()} media ticks from <code>stts</code> · {exactText(track.index.trackDuration)} movie ticks after edit mapping.</p>}
      {track.index && sampleCount === 0 && <p>This track has an empty flat sample table.</p>}
      {sampleCount > 0 && !sample && <p role="status">Enter a sample number from 1 to {sampleCount}.</p>}
      {sample && <div className="audio-mp4-stage" aria-label="Derived local sample">
        <h3>Derived sample {sample.sample}</h3>
        <dl className="audio-mp4-facts">
          <div><dt>{sample.dataReference.selfContained ? 'File byte range' : 'Referenced-source byte range'}</dt><dd>{rangeText(sample.byteRange)} B · {sample.size.toString()} B</dd></div>
          <div><dt>Chunk and description</dt><dd>Chunk {sample.chunk} + {sample.relativeOffset.toString()} B · entry {sample.descriptionIndex} <code>{sample.description.format}</code></dd></div>
          <div><dt>Decode and composition</dt><dd>DTS {sample.dts.toString()} · PTS {sample.pts.toString()} · duration {sample.duration.toString()} media ticks</dd></div>
          <div><dt>Edited presentation</dt><dd>{sample.presentation.length ? sample.presentation.map(({ start, end }) => `[${exactText(start)}, ${exactText(end)})`).join(', ') + ' movie ticks' : 'No presented interval'}</dd></div>
        </dl>
        {mdat && sampleBytePlot(sample, mdat)}
        {mdat && !sample.description.encrypted ? <div className="audio-mp4-buttons">
          <button type="button" disabled={previewRequest !== null} onClick={() => setPreviewRequest({ reader: previewReader, sample })}>Read payload preview</button>
        </div> : <p>Payload preview is unavailable for this sample.</p>}
        {previewRequest && <p role="status" className="audio-mp4-payload-preview">{preview?.result
          ? <>Encoded payload prefix {rangeText(preview.result)} B · {preview.result.bytes.length} B · <code>{mp4Hex(preview.result.bytes) || 'empty sample'}</code></>
          : preview?.error ?? 'Reading payload bytes…'}</p>}
      </div>}
    </>}
  </>
}

export function Mp4LocalInspector() {
  const [session, setSession] = useState<{ key: number; file: File } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const nextKey = useRef(0)

  return <div className="audio-mp4-lab">
    <div className="audio-mp4-controls">
      <label>Inspect a local MP4 or M4A file
        <input ref={fileInput} type="file" accept=".mp4,.m4a,audio/mp4,video/mp4,audio/x-m4a" onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) setSession({ key: ++nextKey.current, file })
        }} />
      </label>
    </div>
    {session ? <>
      <div className="audio-mp4-buttons"><button type="button" onClick={() => {
        if (fileInput.current) fileInput.current.value = ''
        setSession(null)
      }}>Clear file</button></div>
      <LocalFileInspection key={session.key} file={session.file} />
    </> : <p role="status">Choose a file to inspect its audio tracks.</p>}
  </div>
}
