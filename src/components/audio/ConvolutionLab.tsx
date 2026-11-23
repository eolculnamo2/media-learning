import { useState } from 'react'
import { DspPlot } from './DspPlot'
import { inspectConvolution, linearConvolve } from './dspModel'

const presets = {
  average: { label: 'Three-tap smoothing', input: [1, 2, 0, -1], impulse: [0.25, 0.5, 0.25] },
  difference: { label: 'First difference', input: [0, 2, 2, 0, -1], impulse: [1, -1] },
  impulse: { label: 'Unit impulse', input: [1], impulse: [0.25, 0.5, 0.25] },
} as const

export function ConvolutionLab() {
  const [preset, setPreset] = useState<keyof typeof presets>('average')
  const [index, setIndex] = useState(0)
  const { input, impulse } = presets[preset]
  const output = linearConvolve(input, impulse)
  const { terms, output: value } = inspectConvolution(input, impulse, index)
  const limit = Math.max(...input.map(Math.abs), ...impulse.map(Math.abs), ...output.map(Math.abs)) * 1.12

  return (
    <div className="audio-lab audio-dsp-lab">
      <div className="audio-dsp-controls">
        <label>Convolution preset
          <select value={preset} onChange={(event) => {
            setPreset(event.currentTarget.value as keyof typeof presets)
            setIndex(0)
          }}>
            {Object.entries(presets).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Convolution output index <span>{index} of {output.length - 1}</span>
          <input type="range" min={0} max={output.length - 1} value={index} onChange={(event) => setIndex(event.currentTarget.valueAsNumber)} />
        </label>
      </div>
      <div className="audio-trace-controls" role="group" aria-label="Convolution steps">
        <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous output</button>
        <button type="button" disabled={index === output.length - 1} onClick={() => setIndex(index + 1)}>Next output</button>
        <button type="button" onClick={() => setIndex(0)}>Reset step</button>
      </div>
      <p>The model uses dimensionless values and treats the input as zero before and after its record. For output index {index}, tap 0 aligns with input position {index} and each successive tap moves one position left.</p>
      <div className="audio-dsp-charts">
        <DspPlot title="Align input and reversed taps" xLabel="Input index m" yLabel="Value" xDomain={[1 - impulse.length, output.length - 1]} yDomain={[-limit, limit]}
          series={[
            { label: 'Input x[m]', kind: 'input', points: input.map((y, x) => ({ x, y })) },
            { label: 'Aligned taps h[n − m]', kind: 'target', points: terms.map(({ inputIndex: x, tap: y }) => ({ x, y })) },
          ]} markerX={index} stemsFrom={0} />
        <DspPlot title="Output through this step" xLabel="Output index n" yLabel="Value" xDomain={[0, output.length - 1]} yDomain={[-limit, limit]}
          series={[{ label: 'Output y[n]', kind: 'output', points: output.map((y, x) => ({ x, y: x <= index ? y : null })) }]}
          markerX={index} stemsFrom={0} />
      </div>
      <table className="audio-dsp-products">
        <caption>Products for output y[{index}]</caption>
        <thead><tr><th scope="col">Tap k</th><th scope="col">Input n − k</th><th scope="col">x[n − k]</th><th scope="col">h[k]</th><th scope="col">Product</th></tr></thead>
        <tbody>
          {terms.map(({ tapIndex, inputIndex, inBounds, input: sample, tap, product }) => (
            <tr key={tapIndex} data-edge={!inBounds}><th scope="row">{tapIndex}</th><td>{inputIndex}</td><td>{sample}{!inBounds && ' (pad)'}</td><td>{tap}</td><td>{product}</td></tr>
          ))}
        </tbody>
      </table>
      <output className="audio-dsp-output" id="dsp-convolution-result">
        y[{index}] = {terms.map(({ product }) => product < 0 ? `(${product})` : product).join(' + ')} = {value}
      </output>
    </div>
  )
}
