import { scaleBand, scaleLinear } from 'd3'
import { useState } from 'react'
import { DspPlot } from './DspPlot'
import {
  decodePredictionBlock, encodePredictionBlock, losslessBlockSizes, losslessLabBitDepth,
  losslessLabRateHz, losslessLabSamples, losslessMagnitudeDistribution, losslessPredictors,
  losslessPresets, losslessPresetSamples,
} from './losslessPrediction'
import type { LosslessPredictor, LosslessPreset } from './losslessPrediction'

const integer = new Intl.NumberFormat('en-US')

function MagnitudeDistribution({ bins }: { bins: ReturnType<typeof losslessMagnitudeDistribution> }) {
  const shown = bins.filter(({ original, residual }) => original || residual)
  const x = scaleBand(shown.map(({ minimum }) => minimum), [37, 416]).padding(0.2)
  const y = scaleLinear([0, Math.max(1, ...shown.flatMap(({ original, residual }) => [original, residual]))], [143, 12]).nice()
  const label = (minimum: number) => minimum < 1_024 ? String(minimum) : `${minimum / 1_024}k`
  return (
    <figure className="audio-dsp-figure audio-lossless-distribution">
      <figcaption>Magnitude distribution <span>· sample counts</span></figcaption>
      <svg viewBox="0 0 424 184" className="audio-dsp-plot" role="img" aria-label="Counts of original and residual magnitudes by power-of-two band. Exact counts follow in the distribution table.">
        {y.ticks(4).filter(Number.isInteger).map((tick) => (
          <g key={tick}>
            <line className="audio-dsp-gridline" x1={37} x2={416} y1={y(tick)} y2={y(tick)} />
            <text x={31} y={y(tick)} dy=".32em" textAnchor="end">{tick}</text>
          </g>
        ))}
        {shown.map(({ minimum, original, residual }) => {
          const left = x(minimum) ?? 0
          const width = x.bandwidth() / 2
          return (
            <g key={minimum}>
              <rect data-trace="input" x={left} y={y(original)} width={width} height={y(0) - y(original)} />
              <rect data-trace="target" x={left + width} y={y(residual)} width={width} height={y(0) - y(residual)} />
              <text x={left + width} y={159} textAnchor="middle">{label(minimum)}</text>
            </g>
          )
        })}
        <text x={226} y={177} textAnchor="middle">Band start (PCM counts, k = 1,024)</text>
      </svg>
      <ul className="audio-dsp-key" aria-label="Magnitude distribution legend">
        <li data-trace="input">Original</li><li data-trace="target">Residual</li>
      </ul>
      <details>
        <summary>Read exact distribution counts</summary>
        <table className="audio-dsp-products">
          <caption>Nonempty magnitude bands in PCM counts</caption>
          <thead><tr><th scope="col">Magnitude</th><th scope="col">Original</th><th scope="col">Residual</th></tr></thead>
          <tbody>{shown.map(({ minimum, maximum, original, residual }) => (
            <tr key={minimum}>
              <th scope="row">{integer.format(minimum)}{maximum > minimum && `–${integer.format(maximum)}`}</th>
              <td>{original}</td><td>{residual}</td>
            </tr>
          ))}</tbody>
        </table>
      </details>
    </figure>
  )
}

function symmetricDomain(values: readonly number[]): [number, number] {
  const peak = Math.max(1, ...values.map(Math.abs))
  return [-peak, peak]
}

export function LosslessPredictionLab() {
  const [preset, setPreset] = useState<LosslessPreset>('ramp')
  const [predictor, setPredictor] = useState<LosslessPredictor>('fixed-2')
  const [blockSize, setBlockSize] = useState<number>(16)
  const [blockIndex, setBlockIndex] = useState(0)
  const [sampleIndex, setSampleIndex] = useState(2)
  const start = blockIndex * blockSize
  const { block, samples, predictions, residuals, words } = encodePredictionBlock(
    losslessPresetSamples(preset).slice(start, start + blockSize), predictor,
  )
  const rebuilt = decodePredictionBlock(block)
  const order = block.warmup.length
  const residualIndex = sampleIndex - order
  const word = words[residualIndex]
  const pcmDomain = symmetricDomain([...samples, ...predictions])
  const xDomain: [number, number] = [start, start + blockSize - 1]
  const xLabel = 'PCM sample index'
  const markerX = start + sampleIndex
  const point = (y: number, index: number) => ({ x: start + index, y })
  const original = samples.map(point)
  const maxError = Math.max(...rebuilt.map((value, index) => Math.abs(value - samples[index])))
  const { coefficients, coefficientBits, shift } = losslessPredictors[predictor]
  const warmupBits = order * losslessLabBitDepth
  const rawBits = blockSize * losslessLabBitDepth
  const modeledBits = warmupBits + block.residualBits.length + coefficientBits

  return (
    <div className="audio-lab audio-dsp-lab audio-lossless-lab">
      <p>Synthetic mono PCM at 48 kHz and 16 bits per sample. The model writes Rice words with one parameter chosen for the block and decodes them using the selected predictor and warm-up samples. Bit totals omit headers, parameter signaling, padding, and CRCs.</p>
      <div className="audio-dsp-controls">
        <label>Signal
          <select id="lossless-signal" value={preset} onChange={(event) => setPreset(event.target.value as LosslessPreset)}>
            {Object.entries(losslessPresets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Predictor
          <select id="lossless-predictor" value={predictor} onChange={(event) => setPredictor(event.target.value as LosslessPredictor)}>
            {Object.entries(losslessPredictors).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Samples per block
          <select id="lossless-block-size" value={blockSize} onChange={(event) => {
            setBlockSize(Number(event.target.value))
            setBlockIndex(0)
            setSampleIndex(0)
          }}>
            {losslessBlockSizes.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <label>Block
          <select id="lossless-block" value={blockIndex} onChange={(event) => {
            setBlockIndex(Number(event.target.value))
            setSampleIndex(0)
          }}>
            {Array.from({ length: losslessLabSamples / blockSize }, (_, index) => (
              <option key={index} value={index}>Samples {index * blockSize}–{(index + 1) * blockSize - 1}</option>
            ))}
          </select>
        </label>
      </div>
      <output id="lossless-block-readout" className="audio-dsp-output">
        Block spans {(1000 * blockSize / losslessLabRateHz).toFixed(3)} ms. {rawBits} raw PCM bits. {modeledBits} modeled bits
        {' '}({warmupBits} warm-up + {block.residualBits.length} Rice + {coefficientBits} coefficient). Rice k = {block.riceParameter}. Maximum reconstruction error {maxError} counts.
      </output>
      <label className="audio-dsp-inspect">
        Inspect sample <span>{markerX} · {(1000 * markerX / losslessLabRateHz).toFixed(3)} ms from start of record</span>
        <input id="lossless-sample" type="range" min={0} max={blockSize - 1} value={sampleIndex}
          aria-valuetext={`PCM sample ${markerX}`} onChange={(event) => setSampleIndex(Number(event.target.value))} />
      </label>
      <output id="lossless-sample-readout" className="audio-dsp-output">
        Sample {markerX}. Original {integer.format(samples[sampleIndex])} counts. Reconstructed {integer.format(rebuilt[sampleIndex])} counts.
        {residualIndex < 0
          ? ' Warm-up PCM carried directly at this block boundary.'
          : <> Predicted {integer.format(predictions[residualIndex])} counts. Residual {integer.format(residuals[residualIndex])} counts. Rice word <code>{word}</code> ({word.length} {word.length === 1 ? 'bit' : 'bits'}).</>}
      </output>
      <p>{coefficients.length > 0
        ? <>Taps from newest to oldest <code>[{coefficients.join(', ')}]</code>. Divide the weighted sum by {2 ** shift} and round down.</>
        : 'The order-zero predictor always yields zero.'} The distribution compares the same sample positions after warm-up.</p>
      <div className="audio-dsp-charts">
        <DspPlot title="Original and prediction" xLabel={xLabel} yLabel="PCM counts" xDomain={xDomain} yDomain={pcmDomain}
          markerX={markerX} series={[
            { label: 'Original PCM', kind: 'input', points: original },
            { label: 'Prediction', kind: 'target', points: predictions.map((value, i) => point(value, i + order)) },
          ]} />
        <DspPlot title="Residual" xLabel={xLabel} yLabel="PCM counts" xDomain={xDomain} yDomain={symmetricDomain(residuals)}
          markerX={markerX} stemsFrom={0} series={[
            { label: 'Original minus prediction', kind: 'target', points: residuals.map((value, i) => point(value, i + order)) },
          ]} />
        <MagnitudeDistribution bins={losslessMagnitudeDistribution(samples.slice(order), residuals)} />
        <DspPlot title="Decoded reconstruction" xLabel={xLabel} yLabel="PCM counts" xDomain={xDomain} yDomain={pcmDomain}
          markerX={markerX} series={[
            { label: 'Original PCM', kind: 'input', points: original },
            { label: 'Reconstructed PCM', kind: 'output', points: rebuilt.map(point) },
          ]} />
      </div>
    </div>
  )
}
