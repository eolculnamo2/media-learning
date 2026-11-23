import { scaleLinear } from 'd3'
import type { ReactNode } from 'react'
import { formatDecimal, formatFraction, rational } from '../../data/exactRational'
import type { Rational } from '../../data/exactRational'
import { latencyStages } from './audioPerformanceModel'
import type { WorkbenchView } from './audioWorkbenchConfig'
import { DspPlot } from './DspPlot'
import { frameRangeText, sampleTimeText, workbenchLimits } from './audioWorkbenchModel'
import type { buildAudioWorkbench, WorkbenchSelection } from './audioWorkbenchModel'

type Bench = ReturnType<typeof buildAudioWorkbench>

interface PanelContext {
  model: Bench
  selection: WorkbenchSelection
  channel: number
  select: (selection: WorkbenchSelection) => void
}

type TableRow = { heading: ReactNode; cells: ReactNode[]; selected?: boolean }

function EvidenceTable({ title, columns, rows }: { title: string; columns: string[]; rows: TableRow[] }) {
  return <div className="audio-engineering-scroll" tabIndex={0} role="region" aria-label={title}>
    <table className="audio-engineering-table">
      <thead><tr>{columns.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{rows.map(({ heading, cells, selected }, index) => <tr key={index} data-selected={selected}>
        <th scope="row">{heading}</th>{cells.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}

function BenchIndex({ label, name, limit, selected, select }: {
  label: string; name: string; limit: number; selected?: number; select: (value: number) => void
}) {
  return <label className="audio-engineering-index">{label}
    <input name={name} type="number" min={0} max={limit - 1} step={1} value={selected ?? ''} placeholder="0"
      onChange={event => {
        const value = event.target.valueAsNumber
        if (Number.isInteger(value) && value >= 0 && value < limit) select(value)
      }} />
  </label>
}

const asNumber = (value: bigint | undefined) => value === undefined ? undefined : Number(value)
const ms = (time: Rational) => `${formatDecimal(rational(time.numerator * 1000n, time.denominator), 6)} ms`
const bytes = (data: Uint8Array) => Array.from(data, byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')

function timeDomain(start: number, length: number): [number, number] {
  return [start, start + Math.max(1, length - 1)]
}

export function WorkbenchPanel({ view, read }: { view: WorkbenchView; read: () => PanelContext }) {
  const { model, selection, channel, select } = read()
  const links = model.links(selection)
  const selectedSegment = links.selectedSegment
  const selectedUnit = links.selectedUnit
  const linkedFrame = links.sourcePoint ?? links.sourceRanges[0]?.start
  const sourcePreview = linkedFrame ?? 0n
  const channelLabel = model.channels[channel]
  const windowStart = selection.kind === 'bin' ? BigInt(selection.windowStart)
    : sourcePreview - BigInt(Math.min(Number(sourcePreview), workbenchLimits.plotFrames / 2))
  const inspectedUnit = selectedUnit ?? model.unit(selectedSegment?.units.start ?? links.selectedClip?.units.start ?? 0n)
  const inspectedSegment = selectedSegment ?? model.segment(0n)
  const inspectedCallback = selection.kind === 'callback' ? selection.index : -1
  const choose = (kind: 'source' | 'unit' | 'segment' | 'clip' | 'callback', index: number) => select({ kind, index })
  const selectUnit = (index: bigint) => choose('unit', Number(index))
  const unitPicker = <BenchIndex label="Access unit index (zero-based)" name="benchUnit" limit={Number(model.totalUnits)}
    selected={asNumber(selectedUnit?.index)} select={index => choose('unit', index)} />
  const sourcePicker = <BenchIndex label="Source sample-frame index" name="benchSource" limit={Number(model.sourceFrames)}
    selected={asNumber(links.sourcePoint)} select={index => choose('source', index)} />
  const unitButton = (index: bigint) => <button type="button" onClick={() => selectUnit(index)}>{index.toString()}</button>

  switch (view) {
    case 'waveform': {
      const points = model.waveform(windowStart, channel)
      const start = Number(windowStart)
      return <>
        {sourcePicker}
        <DspPlot title={`Source waveform · ${channelLabel}`} xLabel="Source sample frame" yLabel="Normalized amplitude"
          xDomain={timeDomain(start, points.length)} yDomain={[-1, 1]} markerX={asNumber(links.sourcePoint)}
          series={[{ label: 'Generated source', kind: 'input', points: points.map(point => ({ x: Number(point.frame), y: point.value })) }]} />
        <p>Window {frameRangeText({ start: windowStart, end: windowStart + BigInt(points.length) })} · {points.length} plotted frames.
          {links.sourcePoint !== undefined && ` Selected amplitude ${model.pcm(links.sourcePoint, channel).input.toFixed(6)} at ${sampleTimeText(links.sourcePoint, model.rate)}.`}
        </p>
      </>
    }
    case 'pcm': {
      const start = sourcePreview
      return <>
        {sourcePicker}
        <p>{links.sourcePoint === undefined ? 'Previewing' : 'Inspecting'} source sample frame {start.toString()} at {sampleTimeText(start, model.rate)}. Each row is one scalar sample at that frame.</p>
        <EvidenceTable title="PCM values by channel" columns={['Channel', 'Input', 'Stored value', 'Little-endian bytes', 'Normalized']}
          rows={model.channels.map((role, index) => {
            const { code, input } = model.pcm(start, index)
            return { heading: role, selected: index === channel, cells: [input.toFixed(6), code.value.toString(), bytes(code.littleEndian), code.normalized.toFixed(6)] }
          })} />
      </>
    }
    case 'memory': {
      const start = sourcePreview
      return <>
        {sourcePicker}
        <p>{model.config.memory} · {model.memory.planeCount} planes · {model.memory.frameStride.toString()} B per plane step · {model.memory.reservedBytes.toString()} B total address span.</p>
        <p>Byte ranges for source frame {start.toString()} in the modeled shared PCM allocation.</p>
        <EvidenceTable title="Channel memory addresses" columns={['Role', 'Plane', 'Plane base (B)', 'Scalar sample byte range']}
          rows={model.channels.map((role, index) => {
            const { address } = model.pcm(start, index)
            return {
              heading: role, selected: index === channel,
              cells: [address.pointer.plane, address.pointer.byteOffset.toString(), frameRangeText({ start: address.startByte, end: address.endByte })],
            }
          })} />
      </>
    }
    case 'spectrum': {
      const bins = model.spectrum(windowStart, channel)
      const picked = selection.kind === 'bin' ? bins[selection.index] : undefined
      const windowFrames = model.sourceFrames - windowStart < BigInt(workbenchLimits.plotFrames)
        ? model.sourceFrames - windowStart : BigInt(workbenchLimits.plotFrames)
      return <>
        <BenchIndex label="FFT bin index" name="benchBin" limit={bins.length} selected={picked?.index}
          select={index => select({ kind: 'bin', index, windowStart: Number(windowStart) })} />
        <DspPlot title={`Quantized PCM spectrum · ${channelLabel}`} xLabel="Frequency (Hz)" yLabel="One-sided peak amplitude"
          xDomain={[0, model.config.rateHz / 2]} yDomain={[0, 1]} stemsFrom={0} markerX={picked?.frequencyHz}
          series={[{ label: 'Rectangular window', kind: 'input', points: bins.map(bin => ({ x: bin.frequencyHz, y: bin.peakAmplitude })) }]} />
        <p>{workbenchLimits.plotFrames}-point FFT from source {frameRangeText({ start: windowStart, end: windowStart + windowFrames })} · bin spacing {formatFraction(rational(model.rate, BigInt(workbenchLimits.plotFrames)))} Hz.
          {windowFrames < BigInt(workbenchLimits.plotFrames) && ' The short window is zero-padded.'} A bin describes the full window.
        </p>
        {picked && <p>Bin {picked.index} · {picked.frequencyHz} Hz · peak amplitude {picked.peakAmplitude.toFixed(6)}.</p>}
      </>
    }
    case 'frames':
      return <>
        {unitPicker}
        <p>{model.config.unitFrames} nominal PCM frames per codec frame · {sampleTimeText(BigInt(model.config.unitFrames), model.rate)} at this rate. This model assigns one frame to each access unit and models no encoder transform or packet aggregation.</p>
        <EvidenceTable title="Codec frame coverage" columns={['Frame / unit', 'Clip', 'Decoded PCM frames', 'Retained source frames']}
          rows={model.neighboring(inspectedUnit.index, model.totalUnits).map(index => {
            const unit = model.unit(index)
            return { heading: unitButton(index), selected: index === selectedUnit?.index,
              cells: [unit.clip + 1, frameRangeText(unit.decoded), unit.source ? frameRangeText(unit.source) : 'Discarded by trim'] }
          })} />
      </>
    case 'units':
      return <>
        {unitPicker}
        <p>{model.totalUnits.toString()} access units · {model.modeBitrate.toString()} bits/s payload model · media time base 1/{model.config.timescale} s. Coded-unit sizes derive from the bitrate budget. PCM sizes derive from frame width.</p>
        <EvidenceTable title="Access unit packet metadata" columns={['Unit', 'DTS', 'PTS', 'Duration (ticks)', 'Size (B)', 'Logical payload bytes']}
          rows={model.neighboring(inspectedUnit.index, model.totalUnits).map(index => {
            const unit = model.unit(index)
            return { heading: unitButton(index), selected: index === selectedUnit?.index,
              cells: [unit.dts.toString(), unit.pts.toString(), unit.duration.toString(), (unit.bytes.end - unit.bytes.start).toString(), frameRangeText(unit.bytes)] }
          })} />
      </>
    case 'tables': {
      const rows = model.sampleTable(inspectedUnit.index)
      return <>
        {unitPicker}
        <p>A bounded flat ISO BMFF table describes this window. <code>stsc</code> maps it to one synthetic chunk, <code>co64</code> sets its absolute payload base and <code>stts</code> emits adjacent differences of rounded media boundaries.</p>
        {!rows && <p>The selected time base yields a zero-duration entry before the final sample in this window. Increase media ticks per second to construct this flat sample table. The access-unit view still shows the rounded boundaries.</p>}
        {rows && <EvidenceTable title="Resolved flat sample table" columns={['Unit', 'Window sample', 'Chunk / description', 'Chunk base + offset (B)', 'Byte range', 'DTS / Δ (ticks)']}
          rows={rows.map(row => ({
            heading: unitButton(row.index), selected: row.index === selectedUnit?.index,
            cells: [row.sample, `${row.chunk} / ${row.description.format}`, `${row.chunkOffset} + ${row.relativeOffset}`, frameRangeText(row.byteRange), `${row.dts} / ${row.duration}`],
          }))} />}
      </>
    }
    case 'segments': {
      const previous = model.continuity(inspectedSegment.index)
      const anchor = selectedUnit?.index ?? inspectedSegment.units.start
      const segmentRows = model.neighboring(inspectedSegment.index, model.segmentCount).map(index => model.segment(index))
      const earliest = segmentRows[0].decoded.start
      const scale = scaleLinear([0, Number(segmentRows.at(-1)!.decoded.end - earliest)], [5, 415])
      return <>
        <BenchIndex label="Segment index (zero-based)" name="benchSegment" limit={Number(model.segmentCount)}
          selected={asNumber(selectedSegment?.index)} select={index => choose('segment', index)} />
        <p>{model.segmentCount.toString()} segments. Target {model.config.segmentMs} ms. The decoded-frame grid chooses the nearest cumulative nominal unit boundary and the last segment ends with the stream.</p>
        <figure className="audio-engineering-chart">
          <figcaption>Neighboring fragments · purple marks inspected fragment</figcaption>
          <svg viewBox="0 0 420 42" role="img" aria-label="Neighboring fragment spans. Exact boundaries are in the table.">
            {segmentRows.map(row => <g key={row.index.toString()}>
              <rect x={scale(Number(row.decoded.start - earliest))} y={4} width={Math.max(1, scale(Number(row.decoded.end - earliest)) - scale(Number(row.decoded.start - earliest)) - 2)}
                rx={2} height={24} fill={row.index === inspectedSegment.index ? 'var(--audio-encoded)' : 'var(--audio-packaged)'} />
            </g>)}
            <text className="audio-engineering-svg-label" x={5} y={40}>{earliest.toString()} frames</text>
            <text className="audio-engineering-svg-label" x={415} y={40} textAnchor="end">{segmentRows.at(-1)!.decoded.end.toString()} frames</text>
          </svg>
        </figure>
        <EvidenceTable title="Segment boundaries" columns={['Segment', 'Unit range', 'Target start (s)', 'Decode start / end (ticks)', 'Start − target']}
          rows={segmentRows.map(row => ({ heading: <button type="button" onClick={() => choose('segment', Number(row.index))}>{row.index.toString()}</button>,
            selected: row.index === inspectedSegment.index,
            cells: [frameRangeText(row.units), formatFraction(row.requestedStart), `${row.startTick} / ${row.endTick}`, ms(row.startError)] }))} />
        <p>Fragment {inspectedSegment.index.toString()} <code>tfdt</code> {inspectedSegment.startTick.toString()} · continuity {previous.timing}
          {previous.expectedStart !== undefined && ` · previous end ${previous.expectedStart} ticks`}.</p>
        <EvidenceTable title="Fragment run preview" columns={['Unit', 'DTS / duration (ticks)', 'Fragment byte range']}
          rows={model.fragmentPreview(inspectedSegment, anchor).map(row => ({
            heading: unitButton(row.index), selected: row.index === selectedUnit?.index,
            cells: [`${row.dts} / ${row.duration}`, frameRangeText(row.bytes)],
          }))} />
      </>
    }
    case 'timestamps': {
      const position = selectedUnit?.decoded.start ?? selectedSegment?.decoded.start ?? links.selectedClip?.decode.start ?? 0n
      const timestamps = model.timestamps(position)
      const atEnd = model.timestamps(model.totalDecoded)
      return <>
        {unitPicker}
        <p>Audio boundary at decoded frame {position.toString()} ({formatFraction(timestamps.audioTime)} s). Closest video frame at {model.config.videoRate} fps is {timestamps.videoIndex.toString()} ({formatFraction(timestamps.videoTime)} s). Audio − video = {formatFraction(timestamps.error)} s ({ms(timestamps.error)}).</p>
        {links.decodedPoint !== undefined && links.sourcePoint !== undefined && <p>Selected sample · decoded frame {links.decodedPoint.toString()} at {sampleTimeText(links.decodedPoint, model.rate)} · presented frame {links.sourcePoint.toString()} at {sampleTimeText(links.sourcePoint, model.rate)}.</p>}
        <p>Device error at that boundary is {formatDecimal(timestamps.drift.milliseconds, 6)} ms. Error at decoded end is {formatDecimal(atEnd.drift.milliseconds, 6)} ms for {model.config.driftPpm} ppm. Positive error means the device clock is ahead.</p>
        <p>Nominal audio unit period {formatFraction(model.grid.audioPeriod)} s · video period {formatFraction(model.grid.videoPeriod)} s.
          {model.grid.boundary && ` Zero-origin nominal grids coincide every ${formatFraction(model.grid.boundary.period)} s.`}
          {model.config.clips > 1 && ' Independent clip resets can change where this nominal grid applies.'}
          {model.config.codec === 'pcm' && ' The final PCM block of each clip can be short.'}
        </p>
      </>
    }
    case 'trim': {
      const decodeX = scaleLinear([0, Number(model.totalDecoded)], [5, 415])
      const sourceX = scaleLinear([0, Number(model.sourceFrames)], [5, 415])
      return <>
        <p>{model.totalDecoded.toString()} decoded frames → {model.trim.presentedFrames.toString()} presented frames. Presentation is contiguous after applying each clip’s metadata.</p>
        <figure className="audio-engineering-chart">
          <figcaption>Decoded and presented frame spans · orange capped regions are discarded</figcaption>
          <svg viewBox="0 0 420 62" role="img" aria-label="Decoded spans including trim and contiguous presented spans. Exact frame ranges are in the table.">
            {model.clips.map((clip, index) => {
              const keepStart = clip.decode.start + clip.intended.start
              const keepEnd = clip.decode.start + clip.intended.end
              const keep = model.trim.placements[index].output
              return <g key={index}>
                <rect x={decodeX(Number(clip.decode.start))} width={decodeX(Number(clip.decode.end)) - decodeX(Number(clip.decode.start))}
                  y={2} height={21} fill="var(--audio-physical)" />
                <rect x={decodeX(Number(keepStart))} width={decodeX(Number(keepEnd)) - decodeX(Number(keepStart))}
                  y={2} height={21} fill="var(--audio-encoded)" />
                <rect x={sourceX(Number(keep.start))} width={Math.max(1, sourceX(Number(keep.end)) - sourceX(Number(keep.start)) - 1)}
                  y={35} height={21} fill="var(--audio-pcm)" />
              </g>
            })}
          </svg>
        </figure>
        <EvidenceTable title="Per-clip trim and presentation" columns={['Clip', 'Decoded span', 'Leading / trailing discard', 'Presented span', 'Codec unit range']}
          rows={model.clips.map((clip, index) => ({
            heading: <button type="button" onClick={() => choose('clip', index)}>{index + 1}</button>,
            selected: links.selectedClip?.index === index, cells: [frameRangeText(clip.decode), `${clip.intended.start} / ${clip.decodedFrames - clip.intended.end}`,
              frameRangeText(model.trim.placements[index].output), frameRangeText(clip.units)],
          }))} />
      </>
    }
    case 'playback': {
      const timeline = model.playback.callbacks.map(callback => ({
        x: callback.number - 1, y: Number(callback.beforeRead.writeCursor - callback.beforeRead.readCursor),
      }))
      const callback = model.playback.callbacks[Math.max(0, inspectedCallback)]
      return <>
        <BenchIndex label="Device callback index" name="benchCallback" limit={timeline.length}
          selected={inspectedCallback < 0 ? undefined : inspectedCallback} select={index => choose('callback', index)} />
        <DspPlot title="Device ring occupancy before reads" xLabel="Callback index" yLabel="Queued PCM frames"
          xDomain={timeDomain(0, timeline.length)} yDomain={[0, model.config.deviceFrames]} markerX={inspectedCallback < 0 ? undefined : inspectedCallback}
          series={[{ label: 'Before callback', kind: 'output', points: timeline }]} />
        <p>Capacity {model.config.deviceFrames} PCM frames · queue preview {timeline.length} callbacks · nominal device rate {model.config.rateHz} Hz · observed model rate {model.playback.deviceRateHz} Hz.</p>
        <p>Callback {callback.number - 1} at {callback.timeUs} µs: requested {callback.read.requested} · played {callback.read.played} · underrun {callback.read.underrunFrames} · end padding {callback.read.tailPaddingFrames} · after read {Number(callback.read.after.writeCursor - callback.read.after.readCursor)} frames.</p>
        <p>Monotonic read / write before callback {callback.beforeRead.readCursor.toString()} / {callback.beforeRead.writeCursor.toString()} frames · pending upstream {callback.pendingFrames} · all-callback underruns {model.playback.totals.underrunFrames} frames.</p>
      </>
    }
    case 'latency': {
      const { budget, queued, queueTime, deviceTime } = model.latency(inspectedCallback)
      const first = budget.pipeline[0]
      const scale = scaleLinear([0, Number(budget.serialTicks)], [5, 415])
      const duration = (ticks: bigint) => ms(rational(ticks, budget.ticksPerSecond))
      return <>
        <p>First-block budget {duration(budget.serialTicks)}. Throughput period {duration(budget.pipelineTicks)} under the independent-worker assumption.</p>
        <p>{inspectedCallback < 0 ? 'Startup fill' : `Callback ${inspectedCallback} occupancy`}: {queued.toString()} PCM frames = {formatFraction(queueTime)} s at nominal rate. One nominal callback period is {formatFraction(deviceTime)} s. Budget inputs round both to the nearest microsecond.</p>
        <figure className="audio-engineering-chart">
          <figcaption>First-block path · blue worker time, purple wait</figcaption>
          <svg viewBox="0 0 420 34" role="img" aria-label="First block latency contributions. Exact durations are in the table.">
            {first.intervals.map((stage, index) => <rect key={stage.id}
              x={scale(Number(stage.startTick))} width={Math.max(0, scale(Number(stage.endTick)) - scale(Number(stage.startTick)) - 1)}
              y={4} height={25} rx={2} fill={latencyStages[index].kind === 'worker' ? 'var(--audio-pcm)' : 'var(--audio-packaged)'} />)}
          </svg>
        </figure>
        <EvidenceTable title="Latency contributions by stage" columns={['Stage', 'Start', 'Contribution', 'Finish']}
          rows={first.intervals.map((stage, index) => ({
            heading: latencyStages[index].title,
            cells: [duration(stage.startTick), duration(stage.endTick - stage.startTick), duration(stage.endTick)],
          }))} />
      </>
    }
  }
}
