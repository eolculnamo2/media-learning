import { scaleLinear } from 'd3'
import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { formatDecimal, rational } from '../../data/exactRational'
import { latencyBudget, latencyDefaults, latencyStages, pcmThroughput, throughputFormats, throughputPresets } from './audioPerformanceModel'
import type { ThroughputConfig } from './audioPerformanceModel'

const milliseconds = (ticks: bigint, ticksPerSecond: bigint) => formatDecimal(rational(1_000n * ticks, ticksPerSecond), 3)
const whole = (value: bigint) => value.toLocaleString('en-US')
const latencyRanges = { captureUs: 40_000, lookaheadUs: 50_000, processingUs: 50_000, networkUs: 100_000,
  jitterUs: 100_000, decodeUs: 50_000, playbackUs: 100_000, deviceUs: 50_000 }

export function LatencyBudgetLab() {
  const [config, setConfig] = useState(latencyDefaults)
  const [selectedBlock, setSelectedBlock] = useState(0)
  const [selectedStage, setSelectedStage] = useState(3)
  const budget = latencyBudget(config)
  const schedules = [{ label: 'Serialized', blocks: budget.serial }, { label: 'Overlapped', blocks: budget.pipeline }]
  const maxMs = Number(budget.serial[2].finishTick * 1_000n) / Number(budget.ticksPerSecond)
  const x = scaleLinear([0, maxMs], [105, 680]).nice(6)
  const position = (tick: bigint) => x(1_000 * Number(tick) / Number(budget.ticksPerSecond))
  const ms = (ticks: bigint) => milliseconds(ticks, budget.ticksPerSecond)
  const cadence = (interval: bigint) => formatDecimal(rational(budget.ticksPerSecond, interval), 2)
  const reset = () => { setConfig(latencyDefaults); setSelectedBlock(0); setSelectedStage(3) }

  return <div className="audio-lab audio-dsp-lab audio-performance-lab" aria-label="Latency budget">
    <div className="audio-dsp-controls">
      <label>Sample rate
        <select name="latencyRate" value={config.rateHz} onChange={(event) => setConfig({ ...config, rateHz: Number(event.target.value) })}>
          {[44100, 48000, 96000, 192000].map((rate) => <option key={rate} value={rate}>{rate.toLocaleString('en-US')} Hz</option>)}
        </select>
      </label>
      <label>Block size
        <select name="latencyFrames" value={config.frames} onChange={(event) => setConfig({ ...config, frames: Number(event.target.value) })}>
          {[128, 256, 480, 960, 1024, 2048].map((frames) => <option key={frames} value={frames}>{frames} frames</option>)}
        </select>
      </label>
      {latencyStages.map(({ id, title }) => id !== 'frames' && <label key={id}>{title} <span>{config[id] / 1_000} ms</span>
        <input name={id} type="range" min="0" max={latencyRanges[id]} step="500" value={config[id]}
          onChange={(event) => setConfig({ ...config, [id]: event.target.valueAsNumber })} />
      </label>)}
      <label>Inspect block
        <select name="latencyBlock" value={selectedBlock} onChange={(event) => setSelectedBlock(Number(event.target.value))}>
          {[0, 1, 2].map((block) => <option key={block} value={block}>Block {block + 1}</option>)}
        </select>
      </label>
      <label>Highlight stage
        <select name="latencyStage" value={selectedStage} onChange={(event) => setSelectedStage(Number(event.target.value))}>
          {latencyStages.map(({ title }, index) => <option value={index} key={title}>{title}</option>)}
        </select>
      </label>
    </div>
    <button type="button" onClick={reset}>Reset latency budget</button>
    <p className="audio-dsp-output" role="status">First block {ms(budget.serialTicks)} ms end to end in either schedule · Source period {ms(budget.blockTicks)} ms ·
      {' '}Modeled steady-state capacity {cadence(budget.serialTicks)} blocks/s serialized, {cadence(budget.pipelineTicks)} blocks/s overlapped.</p>
    <figure className="audio-performance-chart">
      <figcaption>Three blocks on the source clock · elapsed time in ms</figcaption>
      <div className="audio-performance-scroll" tabIndex={0} role="region" aria-label="Scrollable latency timeline">
        <svg className="audio-dsp-plot" viewBox="0 0 700 174" role="img" aria-label="Serialized and overlapped stage intervals for three blocks">
          {x.ticks(6).map((tick) => <g key={tick}>
            <line className="audio-dsp-gridline" x1={x(tick)} x2={x(tick)} y1="15" y2="147" />
            <text x={x(tick)} y="165" textAnchor="middle">{tick}</text>
          </g>)}
          {schedules.map(({ label, blocks }, lane) => <g key={label}>
            <text x="6" y={40 + lane * 72}>{label}</text>
            {blocks.map(({ intervals, sourceTick, finishTick }, block) => {
              const y = 15 + lane * 72 + block * 18
              return <g key={block} opacity={block === selectedBlock ? 1 : 0.56}>
                <text x="91" y={y + 11} textAnchor="end">{block + 1}</text>
                <line className="audio-latency-wait" x1={position(sourceTick)} x2={position(finishTick)} y1={y + 6} y2={y + 6} />
                {intervals.map(({ id, startTick, endTick }, stage) => {
                  const width = position(endTick) - position(startTick)
                  return <rect key={id} x={position(startTick)} y={y} width={width} height="12"
                    className={stage === selectedStage ? 'audio-latency-highlight' : `audio-latency-${latencyStages[stage].kind}`}>
                    <title>{latencyStages[stage].title} · {ms(startTick)}–{ms(endTick)} ms</title>
                  </rect>
                })}
              </g>
            })}
          </g>)}
        </svg>
      </div>
      <ul className="audio-performance-key"><li data-kind="wait">Residency</li><li data-kind="worker">Worker service</li>
        <li data-kind="highlight">Selected stage</li><li data-kind="queue">Queue wait</li></ul>
    </figure>
    <p className="audio-dsp-output" role="status">Block {selectedBlock + 1} enters at {ms(budget.pipeline[selectedBlock].sourceTick)} ms ·
      {' '}Time from arrival to output {ms(budget.serial[selectedBlock].finishTick - budget.serial[selectedBlock].sourceTick)} ms serialized,
      {' '}{ms(budget.pipeline[selectedBlock].finishTick - budget.pipeline[selectedBlock].sourceTick)} ms overlapped.</p>
    <table className="audio-dsp-products audio-performance-table">
      <caption>Stage timing for block {selectedBlock + 1}, relative to the first source arrival</caption>
      <thead><tr><th scope="col">Stage</th><th scope="col">Duration</th><th scope="col">Serial start</th><th scope="col">Overlap start</th><th scope="col">Wait before stage</th></tr></thead>
      <tbody>{latencyStages.map(({ id, short }, index) => {
        const serial = budget.serial[selectedBlock].intervals[index]
        const pipeline = budget.pipeline[selectedBlock].intervals[index]
        const serialWait = index === 0 ? serial.startTick - budget.serial[selectedBlock].sourceTick : 0n
        return <tr key={id} data-highlight={index === selectedStage}>
          <th scope="row">{short}</th><td>{ms(serial.endTick - serial.startTick)} ms</td><td>{ms(serial.startTick)} ms</td>
          <td>{ms(pipeline.startTick)} ms</td><td>{ms(serialWait)} / {ms(pipeline.queuedTicks)} ms</td>
        </tr>
      })}</tbody>
    </table>
    <p>Wait pairs are serialized / overlapped. An accumulating wait indicates the chosen source cadence exceeds modeled capacity.</p>
  </div>
}

const numericFields = [
  { id: 'rateHz', title: 'Sample rate (Hz)', max: 768_000 },
  { id: 'channels', title: 'Channels per stream', max: 256 },
  { id: 'durationMs', title: 'Buffered duration per stage (ms)', max: 3_600_000 },
  { id: 'streams', title: 'Concurrent streams', max: 4096 },
  { id: 'stages', title: 'Read/write stages', max: 64 },
] as const

type ThroughputInput = Record<typeof numericFields[number]['id'], string> & { format: ThroughputConfig['format'] }

function toInput(config: ThroughputConfig): ThroughputInput {
  return { format: config.format, rateHz: String(config.rateHz), channels: String(config.channels),
    durationMs: String(config.durationMs), streams: String(config.streams), stages: String(config.stages) }
}

function readThroughput(input: ThroughputInput) {
  try {
    return {
      result: pcmThroughput({ format: input.format, rateHz: Number(input.rateHz), channels: Number(input.channels),
        durationMs: Number(input.durationMs), streams: Number(input.streams), stages: Number(input.stages) }),
      error: null,
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { result: null, error: error.message }
  }
}

export function PcmThroughputLab() {
  const [input, setInput] = useState(() => toInput(throughputPresets.stereo))
  const [preset, setPreset] = useState<keyof typeof throughputPresets | 'custom'>('stereo')
  const { result, error } = readThroughput(input)
  const changePreset = (event: ChangeEvent<HTMLSelectElement>) => {
    const name = event.target.value as keyof typeof throughputPresets
    setPreset(name)
    setInput(toInput(throughputPresets[name]))
  }
  const rows = result ? [
    { name: 'One stream payload', value: result.payloadBytesPerSecond },
    { name: 'All streams payload', value: result.allStreamsBytesPerSecond },
    { name: 'One stage read + write', value: result.trafficPerStageBytesPerSecond },
    { name: 'All stages read + write', value: result.trafficBytesPerSecond },
  ] : []
  const width = scaleLinear([0, Number(result?.trafficBytesPerSecond ?? 1n)], [0, 310])

  return <div className="audio-lab audio-dsp-lab audio-performance-lab" aria-label="PCM memory and throughput">
    <div className="audio-dsp-controls">
      <label>Workload preset
        <select name="throughputPreset" value={preset} onChange={changePreset}>
          <option value="stereo">Stereo playback</option><option value="surround">8-channel production</option><option value="dense">64 × 16-channel streams</option>
          {preset === 'custom' && <option value="custom" disabled>Custom</option>}
        </select>
      </label>
      <label>Storage format
        <select name="throughputFormat" value={input.format} onChange={(event) => {
          setInput({ ...input, format: event.target.value as ThroughputConfig['format'] })
          setPreset('custom')
        }}>
          {Object.entries(throughputFormats).map(([id, { title }]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      {numericFields.map(({ id, title, max }) => <label key={id}>{title}
        <input name={id} type="number" step="1" min="1" max={max} value={input[id]}
          onChange={(event) => { setInput({ ...input, [id]: event.target.value }); setPreset('custom') }} />
      </label>)}
    </div>
    {error && <p role="status">{error}.</p>}
    {result && <>
      <p className="audio-dsp-output" role="status">{whole(result.bytesPerFrame)} bytes/frame · {whole(result.frames)} whole frames per stage and stream ·
        {' '}{whole(result.bufferBytes)} bytes per buffer · {whole(result.residentBytes)} bytes total resident.</p>
      <figure className="audio-performance-chart">
        <figcaption>Modeled logical PCM bytes transferred per second</figcaption>
        <div className="audio-performance-scroll audio-throughput-scroll" tabIndex={0} role="region" aria-label="Scrollable throughput comparison">
          <svg className="audio-dsp-plot" viewBox="0 0 540 124" role="img" aria-label="Payload compared with modeled stage read and write traffic">
            {rows.map(({ name, value }, index) => <g key={name}>
              <text x="8" y={22 + index * 29}>{name}</text>
              <rect x="203" y={8 + index * 29} width={width(Number(value))} height="19"
                className={index < 2 ? 'audio-latency-wait' : 'audio-latency-worker'} />
            </g>)}
          </svg>
        </div>
      </figure>
      <dl className="audio-throughput-readout">
        {rows.map(({ name, value }) => <div key={name}>
          <dt>{name}</dt><dd>{whole(value)} B/s · {formatDecimal(rational(value, 1_000_000n), 3)} MB/s</dd>
        </div>)}
      </dl>
    </>}
  </div>
}
