import { scaleBand, scaleLinear } from 'd3'
import { useState } from 'react'
import { matrixPresets, midSide, mixChannelFrame } from './channelModel'

type MixPreset = keyof typeof matrixPresets | 'custom'
type MixRow = ReturnType<typeof mixChannelFrame>[number]

const format = (value: number) => Number.isFinite(value) ? Number(value.toFixed(5)).toString() : '∞'
const numberValue = (value: string, min: number, max: number) => value.trim() !== '' && Number(value) >= min && Number(value) <= max

function MatrixPlot({ labels, row }: { labels: string[]; row: MixRow }) {
  const marks = [...row.products.map((value, index) => ({ label: labels[index], value })), { label: 'After gain', value: row.raw }, { label: 'After limit', value: row.limited }]
  const bound = Math.max(1.12, ...marks.map(({ value }) => Math.abs(value) * 1.06))
  const x = scaleLinear([-bound, bound], [138, 551])
  const height = marks.length * 25 + 35
  const y = scaleBand<number>(marks.map((_, index) => index), [26, height - 5]).padding(0.19)
  return (
    <div className="audio-spatial-scroll" role="region" aria-label="Signed matrix products and output plot" tabIndex={0}>
      <svg className="audio-matrix-plot" width="566" height={height} aria-hidden="true">
        <rect x={x(-1)} width={x(1) - x(-1)} y="25" height={height - 30} className="audio-matrix-nominal" />
        {[-1, 0, 1].map((tick) => (
          <g key={tick}>
            <text x={x(tick)} y="16" textAnchor="middle">{tick}</text>
            <line x1={x(tick)} x2={x(tick)} y1="25" y2={height - 5} className="audio-gridline" />
          </g>
        ))}
        {marks.map(({ label, value }, index) => (
          <g key={index} transform={`translate(0 ${y(index) ?? 0})`}>
            <text x="13" y={y.bandwidth() / 2} dominantBaseline="middle">{label}</text>
            <rect x={x(Math.min(0, value))} width={Math.max(1, Math.abs(x(value) - x(0)))} height={y.bandwidth()} rx="3"
              className="audio-matrix-bar" data-over={index === row.products.length && row.clips} />
          </g>
        ))}
      </svg>
    </div>
  )
}

function MixingEditor({ preset, inputCount, outputCount }: { preset: MixPreset; inputCount: number; outputCount: number }) {
  const settings = preset === 'custom' ? undefined : matrixPresets[preset]
  const [inputs, setInputs] = useState<readonly string[]>(settings?.inputs ?? Array.from({ length: inputCount }, (_, index) => `In ${index + 1}`))
  const [outputs, setOutputs] = useState<readonly string[]>(settings?.outputs ?? Array.from({ length: outputCount }, (_, index) => `Out ${index + 1}`))
  const [samples, setSamples] = useState(inputs.map(() => '0.5'))
  const [coefficients, setCoefficients] = useState(settings?.matrix.map((row) => (
    row.map((weight, index) => String(settings.inputs[index] === 'LFE' ? 0.5 : weight))
  )) ??
    outputs.map((_, row) => inputs.map((_, column) => row === column ? '1' : '0')))
  const [gain, setGain] = useState('1')
  const [lfe, setLfe] = useState('drop')
  const [selected, setSelected] = useState(0)
  const effectiveCoefficients = coefficients.map((row) => row.map((coefficient, index) => (
    lfe === 'drop' && inputs[index].trim().toUpperCase() === 'LFE' ? '0' : coefficient
  )))
  const valid = samples.every((value) => numberValue(value, -1, 1)) && numberValue(gain, 0, 4) &&
    effectiveCoefficients.every((row) => row.every((value) => numberValue(value, -4, 4)))
  const output = valid ? mixChannelFrame(samples.map(Number), effectiveCoefficients.map((row) => row.map(Number)), Number(gain)) : null
  const selectedRow = output?.[selected]
  const inputLabels = inputs.map((label, index) => label.trim() || `In ${index + 1}`)
  const outputLabels = outputs.map((label, index) => label.trim() || `Out ${index + 1}`)
  const stereoComponents = valid && preset === 'stereoMono' ? midSide(Number(samples[0]), Number(samples[1])) : null

  return (
    <>
      <div className="audio-spatial-controls">
        <label>Master gain (linear)
          <input type="number" min="0" max="4" step="any" value={gain} onChange={(event) => setGain(event.target.value)} />
        </label>
        {inputs.some((label) => label.trim().toUpperCase() === 'LFE') && (
          <label>LFE policy
            <select value={lfe} onChange={(event) => setLfe(event.target.value)}>
              <option value="drop">Drop · force column to zero</option>
              <option value="include">Include · use column weights</option>
            </select>
          </label>
        )}
        <label>Inspect output row
          <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
            {outputLabels.map((label, index) => <option key={index} value={index}>{index + 1} · {label}</option>)}
          </select>
        </label>
      </div>
      <div className="audio-spatial-actions">
        <button type="button" onClick={() => setSamples(inputs.map(() => '1'))}>All inputs +1</button>
        <button type="button" onClick={() => setSamples(inputs.map((_, index) => index % 2 ? '-0.5' : '0.5'))}>Alternate +0.5 / −0.5</button>
      </div>
      <div className="audio-spatial-scroll" role="region" aria-label="Editable mixing weights and sample frame" tabIndex={0}>
        <table className="audio-matrix-table">
          <caption>Input values are fractions of full scale. Each coefficient row produces one output.</caption>
          <thead>
            <tr>
              <th scope="col">Matrix</th>
              {inputLabels.map((label, index) => (
                <th scope="col" key={index}>{preset === 'custom' ? (
                  <input aria-label={`Input ${index + 1} name`} placeholder={label} maxLength={12} value={inputs[index]} onChange={(event) => setInputs(inputs.map((value, slot) => slot === index ? event.target.value : value))} />
                ) : label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Input samples</th>
              {inputLabels.map((label, index) => <td key={index}><input aria-label={`Input ${index + 1} (${label}) sample`} type="number" min="-1" max="1" step="any" value={samples[index]}
                onChange={(event) => setSamples(samples.map((value, slot) => slot === index ? event.target.value : value))} /></td>)}
            </tr>
            {coefficients.map((row, rowIndex) => (
              <tr key={rowIndex} data-selected={selected === rowIndex}>
                <th scope="row">{preset === 'custom' ? (
                  <input aria-label={`Output ${rowIndex + 1} name`} placeholder={outputLabels[rowIndex]} maxLength={12} value={outputs[rowIndex]}
                    onChange={(event) => setOutputs(outputs.map((value, slot) => slot === rowIndex ? event.target.value : value))} />
                ) : outputLabels[rowIndex]}</th>
                {row.map((value, column) => {
                  const dropped = lfe === 'drop' && inputs[column].trim().toUpperCase() === 'LFE'
                  return (
                    <td key={column}><input aria-label={`Output ${rowIndex + 1} × input ${column + 1} coefficient`}
                      type="number" min="-4" max="4" step="any" value={dropped ? '0' : value} disabled={dropped}
                      onChange={(event) => setCoefficients(coefficients.map((previous, index) => index === rowIndex ?
                        previous.map((coefficient, slot) => slot === column ? event.target.value : coefficient) : previous))} /></td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selectedRow && <MatrixPlot labels={inputLabels} row={selectedRow} />}
      <div className="audio-stage-readout audio-spatial-readout" aria-live="polite">
        {selectedRow && output ? (
          <>
            <p className="audio-matrix-sum">{outputLabels[selected]} = [{selectedRow.products.map((product, index) => (
              `(${inputLabels[index]}: ${format(Number(samples[index]))} × ${format(Number(effectiveCoefficients[selected][index]))} = ${format(product)})`
            )).join(' + ')}] = {format(selectedRow.sum)} before gain. × {format(Number(gain))} = {format(selectedRow.raw)} after gain.</p>
            <dl className="audio-math">
              {output.map((row, index) => (
                <div key={index} className="audio-matrix-result" data-clips={row.clips}>
                  <dt>{outputLabels[index]} · {row.clips ? 'Clips at ±1' : 'Within full scale'}</dt>
                  <dd>Raw {format(row.raw)} · Limited {format(row.limited)}</dd>
                  <dd>Frame headroom {format(row.headroomDb)} dB</dd>
                  <dd>Peak bound {format(row.peakBound)} · Worst-case headroom {format(row.worstCaseHeadroomDb)} dB</dd>
                </div>
              ))}
            </dl>
            {stereoComponents && <p>Mid {format(stereoComponents.mid)} · Side {format(stereoComponents.side)} using half-sum and half-difference.</p>}
          </>
        ) : <p className="audio-matrix-error">Enter finite samples from −1 to 1, coefficients from −4 to 4, and gain from 0 to 4.</p>}
      </div>
    </>
  )
}

export function ChannelMixingMatrix() {
  const [preset, setPreset] = useState<MixPreset>('stereoMono')
  const [inputCount, setInputCount] = useState(3)
  const [outputCount, setOutputCount] = useState(2)
  const [reset, setReset] = useState(0)
  const counts = Array.from({ length: 8 }, (_, index) => index + 1)
  return (
    <div className="audio-lab audio-spatial-lab">
      <div className="audio-spatial-controls">
        <label>Mix preset
          <select value={preset} onChange={(event) => setPreset(event.target.value as MixPreset)}>
            {Object.entries(matrixPresets).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            <option value="custom">Custom</option>
          </select>
        </label>
        {preset === 'custom' && (
          <>
            <label>Custom inputs
              <select value={inputCount} onChange={(event) => setInputCount(Number(event.target.value))}>
                {counts.map((count) => <option key={count}>{count}</option>)}
              </select>
            </label>
            <label>Custom outputs
              <select value={outputCount} onChange={(event) => setOutputCount(Number(event.target.value))}>
                {counts.map((count) => <option key={count}>{count}</option>)}
              </select>
            </label>
          </>
        )}
        <button type="button" onClick={() => setReset(reset + 1)}>Reset matrix values</button>
      </div>
      <MixingEditor key={`${preset}:${inputCount}:${outputCount}:${reset}`} preset={preset} inputCount={inputCount} outputCount={outputCount} />
    </div>
  )
}
