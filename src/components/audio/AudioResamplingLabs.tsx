import { scaleLinear } from 'd3'
import { useMemo, useState } from 'react'
import { DspPlot } from './DspPlot'
import {
  compareResampling, comparisonMethods, makeResamplerTrace, stateLabSamples,
} from './audioResamplingExamples'
import { clockStepSeconds, resamplingRatio, simulateClockCorrection } from './audioResamplingModel'
import type { ResamplingMethod } from './audioResamplingModel'

const fixed = (value: number, places = 3) => value.toFixed(places)
const waveform = (values: readonly number[], rate: number) => values.map((y, index) => ({ x: index * 1000 / rate, y }))

export function ResamplingComparisonLab() {
  const [rate, setRate] = useState<Parameters<typeof compareResampling>[0]>(16000)
  const [highTone, setHighTone] = useState<Parameters<typeof compareResampling>[1]>(12000)
  const [selected, setSelected] = useState(3)
  const result = useMemo(() => compareResampling(rate, highTone), [rate, highTone])
  const { up, down } = resamplingRatio(48000, rate)
  const waveformCount = Math.floor(rate * 0.002) + 1
  const marker = selected * 1000 / rate
  const position = selected * down / up
  const spectrumPoints = (bins: typeof result.inputSpectrum) => bins.map(({ frequencyHz, peakAmplitude }) => ({ x: frequencyHz / 1000, y: peakAmplitude }))

  return <div className="audio-timeline-lab audio-dsp-lab" aria-label="Resampling method comparison">
    <div className="audio-dsp-controls">
      <label htmlFor="resampling-rate">Output rate
        <select id="resampling-rate" value={rate} onChange={event => { setRate(Number(event.target.value) as typeof rate); setSelected(3) }}>
          {[16000, 32000, 44100, 48000, 96000].map(value => <option key={value} value={value}>{value / 1000} kHz</option>)}
        </select>
      </label>
      <label htmlFor="resampling-tone">Upper tone
        <select id="resampling-tone" value={highTone} onChange={event => setHighTone(Number(event.target.value) as typeof highTone)}>
          {[6000, 12000, 18000].map(value => <option key={value} value={value}>{value / 1000} kHz</option>)}
        </select>
      </label>
      <label htmlFor="resampling-output-frame">Inspect output frame {selected}
        <input id="resampling-output-frame" type="range" min={0} max={waveformCount - 1} value={selected} onChange={event => setSelected(Number(event.target.value))} />
      </label>
    </div>
    <output id="resampling-comparison-readout" className="audio-dsp-output" htmlFor="resampling-rate resampling-tone resampling-output-frame">
      Output/input ratio {up}/{down}. Output frame {selected} at {fixed(marker)} ms reads input position {fixed(position, 4)} in the analysis interval.
      {' '}{result.aliasHz === undefined ? 'Both tones are below output Nyquist.' : `The upper tone can fold to ${result.aliasHz / 1000} kHz without sufficient low-pass rejection.`}
    </output>
    <div className="audio-dsp-charts">
      <DspPlot title="Reconstructed waveform" xLabel="Time in analysis interval (ms)" yLabel="Normalized amplitude"
        xDomain={[0, 2]} yDomain={[-1.2, 1.2]} markerX={marker}
        series={[
          { label: 'Ideal reference', kind: 'target', points: waveform(result.reference.slice(0, waveformCount), rate) },
          ...result.methods.map(({ label, kind, output }) => ({ label, kind, points: waveform(output.slice(0, waveformCount), rate) })),
        ]} />
      <DspPlot title="Input spectrum" xLabel="Frequency (kHz)" yLabel="Peak amplitude"
        xDomain={[0, Math.max(24, rate / 2000)]} yDomain={[0, 0.7]}
        series={[{ label: '48 kHz input', kind: 'input', points: spectrumPoints(result.inputSpectrum) }]} />
      <DspPlot title="Output spectra" xLabel="Frequency (kHz)" yLabel="Peak amplitude"
        xDomain={[0, Math.max(24, rate / 2000)]} yDomain={[0, 0.7]} markerX={result.aliasHz === undefined ? undefined : result.aliasHz / 1000}
        series={result.methods.map(({ label, kind, bins }) => ({ label, kind, points: spectrumPoints(bins) }))} />
    </div>
    <table id="resampling-errors" className="audio-dsp-products">
      <caption>Reconstruction error over 10 ms</caption>
      <thead><tr><th scope="col">Method</th><th scope="col">Frame value</th><th scope="col">Mean squared error</th>
        {result.aliasHz !== undefined && <th scope="col">Alias peak</th>}
      </tr></thead>
      <tbody>
        <tr><th scope="row">Ideal reference</th><td>{fixed(result.reference[selected], 5)}</td><td>0</td>
          {result.aliasHz !== undefined && <td>0</td>}
        </tr>
        {result.methods.map(({ label, output, meanSquaredError, aliasAmplitude }) => <tr key={label}>
          <th scope="row">{label}</th><td>{fixed(output[selected], 5)}</td><td>{meanSquaredError.toExponential(3)}</td>
          {aliasAmplitude !== undefined && <td>{aliasAmplitude.toExponential(3)}</td>}
        </tr>)}
      </tbody>
    </table>
  </div>
}

function ResamplerBufferPlot({ event }: { event: ReturnType<typeof makeResamplerTrace>[number] }) {
  const { before, after, output } = event
  const cursor = after.index + after.phase / after.phaseDenominator
  const x = scaleLinear([-6, 37], [32, 442])
  const y = scaleLinear([-1, 1], [70, 30])
  const yOutput = scaleLinear([-1, 1], [133, 93])
  return <figure className="audio-dsp-figure">
    <figcaption>Input buffer and output from this operation</figcaption>
    <svg className="audio-dsp-plot audio-resampler-buffer" viewBox="0 0 456 157" role="img"
      aria-label="Input frames above, emitted outputs below, on the same input-frame axis">
      <line className="audio-dsp-gridline" x1={x(-6)} x2={x(37)} y1={y(0)} y2={y(0)} />
      <line className="audio-dsp-gridline" x1={x(-6)} x2={x(37)} y1={yOutput(0)} y2={yOutput(0)} />
      {!after.ended && <rect className="resampler-support" x={x(after.nextSupport.first - 0.4)} y={23}
        width={x(after.nextSupport.last + 0.4) - x(after.nextSupport.first - 0.4)} height={54} />}
      {stateLabSamples.map((sample, index) => {
        const status = index >= after.received ? 'future' : index < after.firstBuffered ? 'released' : index < after.index ? 'history' : 'ahead'
        return <g key={index} data-buffer-status={status}>
          <line x1={x(index)} x2={x(index)} y1={y(0)} y2={y(sample)} />
          <circle cx={x(index)} cy={y(sample)} r={2} />
        </g>
      })}
      {output.map((sample, offset) => {
        const at = (before.emitted + offset) * 1.5
        return <g key={at} data-buffer-status="output"><line x1={x(at)} x2={x(at)} y1={yOutput(0)} y2={yOutput(sample)} />
          <circle cx={x(at)} cy={yOutput(sample)} r={2} />
        </g>
      })}
      {!after.ended && <line className="audio-dsp-marker" x1={x(cursor)} x2={x(cursor)} y1={13} y2={84} />}
      {[0, 5, 10, 15, 20, 25, 30, 35].map(index => <text key={index} x={x(index)} y={148} textAnchor="middle">{index}</text>)}
      <text x={6} y={17}>PCM in</text><text x={6} y={85}>PCM out</text>
    </svg>
    <ul className="audio-dsp-key audio-resampler-key" aria-label="Input buffer legend">
      <li data-buffer-status="history">Retained history</li>
      <li data-buffer-status="ahead">Buffered at or ahead of cursor</li>
      <li data-buffer-status="released">Released</li>
      <li data-buffer-status="future">Not yet supplied</li>
      <li data-buffer-status="output">New output</li>
      <li className="resampler-support-key">Next support and cursor</li>
    </ul>
  </figure>
}

export function ResamplerStateLab() {
  const [method, setMethod] = useState<ResamplingMethod>('windowedSinc')
  const [block, setBlock] = useState<Parameters<typeof makeResamplerTrace>[1]>(5)
  const [selected, setSelected] = useState(1)
  const trace = useMemo(() => makeResamplerTrace(method, block), [method, block])
  const event = trace[selected]
  const state = event.after
  return <div className="audio-timeline-lab audio-dsp-lab" aria-label="Resampler state trace">
    <div className="audio-dsp-controls">
      <label htmlFor="resampling-state-method">Interpolation
        <select id="resampling-state-method" value={method}
          onChange={event => { setMethod(event.target.value as typeof method); setSelected(1) }}>
          {comparisonMethods.map(({ method, label }) => <option key={method} value={method}>{label}</option>)}
        </select>
      </label>
      <label htmlFor="resampling-block-size">Input frames per block
        <select id="resampling-block-size" value={block} onChange={event => { setBlock(Number(event.target.value) as typeof block); setSelected(1) }}>
          {[4, 5, 8, 10].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <label htmlFor="resampling-operation">Operation {selected} of {trace.length - 1}
        <input id="resampling-operation" type="range" min={0} max={trace.length - 1} value={selected}
          onChange={event => setSelected(Number(event.target.value))} aria-valuetext={event.label} />
      </label>
    </div>
    <div className="audio-timeline-controls">
      <button onClick={() => setSelected(0)} disabled={selected === 0}>Reset to start</button>
      <button onClick={() => setSelected(selected + 1)} disabled={selected === trace.length - 1}>Next operation</button>
    </div>
    <ResamplerBufferPlot event={event} />
    <output id="resampling-state-readout" className="audio-dsp-output" htmlFor="resampling-state-method resampling-block-size resampling-operation">
      {event.label}. Received {state.received} input frames. Emitted {event.output.length} this operation, {state.emitted} total.
      {' '}Pending within the received duration: {state.delayedOutputFrames} {state.delayedOutputFrames === 1 ? 'frame' : 'frames'}.
      {' '}{state.ended ? 'Drained and released all input.' : <>
        Next input position {state.index} + {state.phase}/{state.phaseDenominator}.
        {' '}Support [{state.nextSupport.first}, {state.nextSupport.last + 1}).
        {' '}Retained {state.historyFrames} history frames and {state.bufferedAheadFrames} frames at or ahead of the cursor.
      </>}
    </output>
  </div>
}

const nominalRate = 48000
const defaultClockSettings = { source: 150, sink: 0, capacity: 480, seconds: 60 }

export function ClockCorrectionLab() {
  const [source, setSource] = useState(defaultClockSettings.source)
  const [sink, setSink] = useState(defaultClockSettings.sink)
  const [capacity, setCapacity] = useState(defaultClockSettings.capacity)
  const [seconds, setSeconds] = useState(defaultClockSettings.seconds)
  const [correction, setCorrection] = useState(true)
  const [selected, setSelected] = useState(defaultClockSettings.seconds * 10)
  const targetFrames = capacity / 2
  const { trace, fixedRatio } = useMemo(() => {
    const common = { nominalRateHz: nominalRate, sourcePpm: source, sinkPpm: sink, capacityFrames: capacity, targetFrames, steps: seconds * 10 }
    const fixedRatio = simulateClockCorrection({ ...common, correction: false })
    return { fixedRatio, trace: correction ? simulateClockCorrection({ ...common, correction: true }) : fixedRatio }
  }, [capacity, correction, seconds, sink, source, targetFrames])
  const sample = trace[selected]
  const baseline = fixedRatio[selected]
  const stride = Math.max(1, Math.ceil(seconds * 10 / 240))
  const chartPoints = (samples: typeof trace, metric: 'occupancy' | 'correctionPpm' | 'clockErrorFrames') =>
    samples.filter(({ step }) => step % stride === 0 || step === selected || step === seconds * 10)
      .map(entry => ({ x: entry.seconds, y: entry[metric] }))
  const errorBound = Math.max(1, Math.abs(trace.at(-1)!.clockErrorFrames))
  const xDomain: [number, number] = [0, seconds]
  const clockInput = (id: string, label: string, value: number, setValue: (value: number) => void) =>
    <label htmlFor={id}>{label} <span>{value} ppm</span>
      <input id={id} type="range" min={-1000} max={1000} step={10} value={value}
        onChange={event => setValue(Number(event.target.value))} />
    </label>

  return <div className="audio-timeline-lab audio-dsp-lab" aria-label="Two-clock queue model">
    <div className="audio-dsp-controls">
      {clockInput('resampling-source-ppm', 'Source clock', source, setSource)}
      {clockInput('resampling-sink-ppm', 'Sink clock', sink, setSink)}
      <label htmlFor="resampling-capacity">Queue capacity
        <select id="resampling-capacity" value={capacity} onChange={event => setCapacity(Number(event.target.value))}>
          {[240, 480, 960, 1920].map(value => <option key={value} value={value}>{value} input frames</option>)}
        </select>
      </label>
      <label htmlFor="resampling-horizon">Simulation duration
        <select id="resampling-horizon" value={seconds} onChange={event => { const next = Number(event.target.value); setSeconds(next); setSelected(next * 10) }}>
          {[10, 30, 60, 120, 600].map(value => <option key={value} value={value}>{value} seconds</option>)}
        </select>
      </label>
      <label htmlFor="resampling-clock-step">Inspect time <span>{fixed(sample.seconds, 1)} s</span>
        <input id="resampling-clock-step" type="range" min={0} max={seconds * 10} value={selected}
          aria-valuetext={`${fixed(sample.seconds, 1)} seconds`}
          onChange={event => setSelected(Number(event.target.value))} />
      </label>
    </div>
    <div className="audio-timeline-controls">
      <label><span><input type="checkbox" id="resampling-correction" checked={correction} onChange={event => setCorrection(event.target.checked)} /> Enable correction</span></label>
      <button onClick={() => {
        setSource(defaultClockSettings.source); setSink(defaultClockSettings.sink); setCapacity(defaultClockSettings.capacity)
        setSeconds(defaultClockSettings.seconds); setSelected(defaultClockSettings.seconds * 10); setCorrection(true)
      }}>Reset clock settings</button>
    </div>
    <output id="resampling-clock-readout" className="audio-dsp-output"
      htmlFor="resampling-source-ppm resampling-sink-ppm resampling-capacity resampling-horizon resampling-clock-step resampling-correction">
      At {fixed(sample.seconds, 1)} s, source minus sink is {fixed(sample.clockErrorFrames)} nominal frames ({fixed(sample.clockErrorFrames * 1000 / nominalRate)} ms).
      {' '}Queue {sample.occupancy}/{capacity} input frames, target {targetFrames}.
      {' '}Read step {fixed(1 + sample.correctionPpm / 1000000, 6)} input frames per output frame ({sample.correctionPpm} ppm).
      {' '}{clockStepSeconds * 1000} ms tick: {sample.incoming} arrived, {sample.sinkFrames} sink frames requested, {sample.demand} input frames demanded.
      {' '}Underrun {sample.underrun} this tick and {sample.totalUnderrun} total. Overrun {sample.overrun} this tick and {sample.totalOverrun} total.
      {correction && <> Fixed ratio totals at this time: underrun {baseline.totalUnderrun}, overrun {baseline.totalOverrun}.</>}
    </output>
    <div className="audio-dsp-charts">
      <DspPlot title="Queue occupancy" xLabel="Reference time (s)" yLabel="Input frames" xDomain={xDomain} yDomain={[0, capacity]}
        markerX={sample.seconds} series={[
          { label: 'Target', kind: 'target', points: [{ x: 0, y: targetFrames }, { x: seconds, y: targetFrames }] },
          ...(correction ? [{ label: 'Fixed ratio', kind: 'input' as const, points: chartPoints(fixedRatio, 'occupancy') }] : []),
          { label: correction ? 'Corrected' : 'Fixed ratio', kind: 'output', points: chartPoints(trace, 'occupancy') },
        ]} />
      <DspPlot title="Ratio adjustment" xLabel="Reference time (s)" yLabel="Read-step adjustment (ppm)" xDomain={xDomain}
        yDomain={[-500, 500]} markerX={sample.seconds}
        series={[{ label: 'Applied correction', kind: 'output', points: chartPoints(trace, 'correctionPpm') }]} />
      <DspPlot title="Accumulated clock error" xLabel="Reference time (s)" yLabel="Nominal frames" xDomain={xDomain}
        yDomain={[-errorBound, errorBound]} markerX={sample.seconds}
        series={[{ label: 'Source minus sink', kind: 'secondary', points: chartPoints(trace, 'clockErrorFrames') }]} />
    </div>
  </div>
}
