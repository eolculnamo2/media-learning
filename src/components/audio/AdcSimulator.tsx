import { useMemo, useState } from 'react'
import { line, scaleLinear } from 'd3'
import { adcDefaults, adcTrace } from './adcModel'
import type { AdcSettings } from './adcModel'
import { sampleRateHz } from './pcmModel'

const formatHz = (frequency: number) => `${frequency.toLocaleString('en-US')} Hz`
const number = (value: number) => (Math.abs(value) < 0.00005 ? 0 : value).toFixed(4)

function AdcPlot({ trace, selected }: { trace: ReturnType<typeof adcTrace>; selected: number }) {
  const width = 600
  const left = 59
  const right = width - 18
  const signalTop = 19
  const signalBottom = 174
  const errorTop = 199
  const errorBottom = 247
  const limit = Math.max(1, ...trace.points.flatMap(({ reference, reconstruction }) => [Math.abs(reference), Math.abs(reconstruction)]))
  const maxError = Math.max(0.005, ...trace.samples.map(({ error }) => Math.abs(error)))
  const last = trace.samples[trace.samples.length - 1]
  const x = scaleLinear([0, last.timeSeconds], [left, right])
  const y = scaleLinear([-limit, limit], [signalBottom, signalTop])
  const errorY = scaleLinear([-maxError, maxError], [errorBottom, errorTop])
  const curve = (read: (point: typeof trace.points[number]) => number) => line<typeof trace.points[number]>()
    .x(({ timeSeconds }) => x(timeSeconds)).y((point) => y(read(point)))(trace.points) ?? undefined
  const xTicks = [0, 6, 12, 18, 24].map((index) => trace.samples[index].timeSeconds)

  return (
    <svg className="audio-adc-plot" viewBox={`0 0 ${width} 295`} role="img" aria-labelledby="adc-plot-title adc-plot-description">
      <title id="adc-plot-title">ADC input, quantized samples, reconstruction, and sample error</title>
      <desc id="adc-plot-description">The upper panel plots amplitude against time. The lower panel plots quantized amplitude minus measured amplitude. Use the sample index control to inspect a point numerically.</desc>
      {xTicks.map((time) => (
        <g key={time}>
          <line className="audio-gridline" x1={x(time)} x2={x(time)} y1={signalTop} y2={errorBottom} />
          <text x={x(time)} y={272} textAnchor="middle">{Number((time * 1000).toFixed(3))}</text>
        </g>
      ))}
      <text x={(left + right) / 2} y={292} textAnchor="middle">Time (ms)</text>
      {[-limit, 0, limit].map((amplitude) => (
        <g key={amplitude}>
          <line className="audio-gridline" x1={left} x2={right} y1={y(amplitude)} y2={y(amplitude)} />
          <text x={left - 8} y={y(amplitude) + 5} textAnchor="end">{amplitude.toFixed(2)}</text>
        </g>
      ))}
      <text x={left} y={12}>Normalized amplitude</text>
      <text x={left} y={194}>Error</text>
      <line className="audio-gridline" x1={left} x2={right} y1={errorY(0)} y2={errorY(0)} />
      <text x={left - 8} y={errorY(maxError) + 5} textAnchor="end">{maxError.toPrecision(2)}</text>
      <text x={left - 8} y={errorY(-maxError) + 5} textAnchor="end">{(-maxError).toPrecision(2)}</text>
      <line className="audio-adc-selection" x1={x(trace.samples[selected].timeSeconds)} x2={x(trace.samples[selected].timeSeconds)} y1={signalTop} y2={errorBottom} />
      <path className="audio-adc-input" d={curve(({ reference }) => reference)} />
      {trace.points[0].alias !== undefined && <path className="audio-adc-alias" d={curve(({ alias }) => alias ?? 0)} />}
      <path className="audio-adc-reconstruction" d={curve(({ reconstruction }) => reconstruction)} />
      {trace.samples.map(({ index, timeSeconds, measured, normalized, error, clipped }) => (
        <g key={index} transform={`translate(${x(timeSeconds)} 0)`}>
          <line className="audio-adc-error" y1={errorY(0)} y2={errorY(error)} />
          <circle className="audio-adc-error-point" cy={errorY(error)} r={index === selected ? 4 : 2.4} />
          <circle className="audio-adc-measured" cy={y(measured)} r={index === selected ? 6 : 4} />
          <rect className="audio-adc-quantized" data-clipped={clipped} x={index === selected ? -4 : -2.5} y={y(normalized) - (index === selected ? 4 : 2.5)}
            width={index === selected ? 8 : 5} height={index === selected ? 8 : 5} />
        </g>
      ))}
    </svg>
  )
}

export function AdcSimulator() {
  const [settings, setSettings] = useState(adcDefaults)
  const [selected, setSelected] = useState(0)
  const trace = useMemo(() => adcTrace(settings), [settings])
  const sample = trace.samples[selected]
  const update = <Key extends keyof AdcSettings>(key: Key, value: AdcSettings[Key]) => setSettings({ ...settings, [key]: value })

  return (
    <div className="audio-lab audio-pcm-lab">
      <div className="audio-pcm-controls">
        <label>Input signal
          <select value={settings.signal} onChange={(event) => update('signal', event.target.value === 'tone' ? 'tone' : 'two-tone')}>
            <option value="tone">Cosine tone</option>
            <option value="two-tone">Cosine + second harmonic</option>
          </select>
        </label>
        <label>Frequency (Hz)
          <input type="range" min={100} max={24000} step={100} value={settings.frequencyHz} onChange={(event) => update('frequencyHz', event.target.valueAsNumber)} />
          <span>{formatHz(settings.frequencyHz)}</span>
        </label>
        <label>Peak input amplitude
          <input type="range" min={0} max={2} step={0.05} value={settings.amplitude} onChange={(event) => update('amplitude', event.target.valueAsNumber)} />
          <span>{settings.amplitude.toFixed(2)} × full scale</span>
        </label>
        <label>Sample rate (Hz)
          <select value={settings.sampleRate} onChange={(event) => update('sampleRate', sampleRateHz(Number(event.target.value)))}>
            {[8000, 16000, 44100, 48000].map((rate) => <option key={rate} value={rate}>{formatHz(rate)}</option>)}
          </select>
        </label>
        <label>Quantizer bit depth
          <select value={settings.bits} onChange={(event) => update('bits', Number(event.target.value))}>
            {[2, 3, 4, 8, 12, 16, 24].map((bits) => <option key={bits} value={bits}>{bits} bits</option>)}
          </select>
        </label>
        <label className="audio-pcm-checkbox">
          <input type="checkbox" checked={settings.antiAlias} onChange={(event) => update('antiAlias', event.target.checked)} />
          Ideal anti-alias filter
        </label>
      </div>
      <div className="audio-pcm-actions">
        <button type="button" onClick={() => {
          setSettings({ ...adcDefaults, frequencyHz: 6000 })
          setSelected(0)
        }}>Compare 6 kHz and 2 kHz</button>
        <button type="button" onClick={() => {
          setSettings(adcDefaults)
          setSelected(0)
        }}>Reset ADC</button>
      </div>
      <figure className="audio-adc-figure">
        <ul className="audio-adc-legend">
          <li><span className="audio-adc-key input" />Continuous input</li>
          <li><span className="audio-adc-key measured" />Measured sample</li>
          <li><span className="audio-adc-key quantized" />Quantized sample</li>
          <li><span className="audio-adc-key reconstruction" />Sinc reconstruction</li>
          {trace.points[0].alias !== undefined && <li><span className="audio-adc-key alias" />Unfiltered alias</li>}
          <li><span className="audio-adc-key error" />Quantized − measured</li>
        </ul>
        <div className="audio-adc-scroll" tabIndex={0} role="region" aria-label="Scrollable ADC charts">
          <AdcPlot trace={trace} selected={selected} />
        </div>
        <figcaption>
          Nyquist {formatHz(trace.nyquistHz)}. RMS error {number(trace.rmsError)} full scale over the {trace.samples.length} plotted samples.
          {' '}{trace.clippingCount} saturated {trace.clippingCount === 1 ? 'sample' : 'samples'}.
          {trace.filteredHz.length > 0 && ` Filter removed ${trace.filteredHz.map(formatHz).join(' and ')} before sampling.`}
          {trace.points[0].alias !== undefined && ` With the filter off, the ${formatHz(settings.frequencyHz)} input and the ${formatHz(trace.aliasHz)} zero-phase cosine produce the same samples.`}
        </figcaption>
      </figure>
      <label className="audio-pcm-inspect" htmlFor="adc-sample-index">Inspect sample index {selected}</label>
      <input className="audio-pcm-index" id="adc-sample-index" type="range" min={0} max={trace.samples.length - 1} value={selected}
        onChange={(event) => setSelected(event.target.valueAsNumber)} />
      <output className="audio-pcm-output" htmlFor="adc-sample-index">
        {[
          `Sample ${sample.index}`, `${(sample.timeSeconds * 1000).toFixed(4)} ms`,
          `measured ${number(sample.measured)}`, `code ${sample.code}`,
          `quantized ${number(sample.normalized)}`, `error ${number(sample.error)}`,
          ...(sample.clipped ? ['saturated'] : []),
        ].join(' · ')}
      </output>
    </div>
  )
}
