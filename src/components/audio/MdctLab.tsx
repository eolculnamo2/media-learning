import { useMemo, useState } from 'react'
import { DspPlot } from './DspPlot'
import { transformSignal } from './frequencyTransforms'
import { lappedMdct } from './mdctModel'

const sampleRateHz = 8000
const sampleCount = 613
const presets = { constant: 'Constant tone', impulse: 'Impulse', transients: 'Transient-rich' } as const
type MdctPreset = keyof typeof presets

function peakScale(...series: ArrayLike<number>[]) {
  return Math.max(0.1, ...series.flatMap((values) => Array.from(values, Math.abs)))
}

function samplePoints(values: ArrayLike<number>, start: number) {
  return Array.from(values, (y, offset) => ({ x: start + offset, y }))
}

export function MdctLab() {
  const [advance, setAdvance] = useState(64)
  const [quantizationStep, setQuantizationStep] = useState(0)
  const [preset, setPreset] = useState<MdctPreset>('transients')
  const [selectedSample, setSelectedSample] = useState(128)
  const [selectedCoefficient, setSelectedCoefficient] = useState(0)
  const input = useMemo(() => transformSignal({
    preset, length: sampleCount, sampleRateHz,
    frequencyHz: 625, secondFrequencyHz: 1660, amplitude: 0.6, secondAmplitude: 0.3,
  }), [preset])
  const result = useMemo(() => lappedMdct(input, advance, quantizationStep), [input, advance, quantizationStep])
  const interval = Math.floor(selectedSample / advance)
  const previous = result.blocks[interval]
  const current = result.blocks[interval + 1]
  const localSample = selectedSample - current.start
  const coefficient = Math.min(selectedCoefficient, advance - 1)
  const windowedInput = result.weights.map((weight, n) => (input[current.start + n] ?? 0) * weight)
  const previousHalf = previous.synthesis.slice(advance)
  const currentHalf = current.synthesis.slice(0, advance)
  const original = Float64Array.from({ length: advance }, (_, n) => input[current.start + n] ?? 0)
  const sum = previousHalf.map((value, n) => value + currentHalf[n])
  const firstWeight = result.weights[localSample + advance]
  const secondWeight = result.weights[localSample]
  const maxInverse = peakScale(windowedInput, current.inverse)
  const maxCoefficient = peakScale(current.coefficients, current.codedCoefficients)
  const maxSample = peakScale(original, previousHalf, currentHalf, sum)
  const first = previousHalf[localSample]
  const second = currentHalf[localSample]
  const end = Math.min(sampleCount, current.start + advance)

  return (
    <div className="audio-panel audio-dsp-lab" aria-label="MDCT laboratory">
      <div className="audio-dsp-controls">
        <label>MDCT signal
          <select value={preset} onChange={(event) => setPreset(event.target.value as MdctPreset)}>
            {Object.entries(presets).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label>MDCT advance
          <select value={advance} onChange={(event) => setAdvance(Number(event.target.value))}>
            {[32, 64, 128].map((value) => <option value={value} key={value}>{value} samples</option>)}
          </select>
        </label>
        <label>Coefficient quantization step
          <select value={quantizationStep} onChange={(event) => setQuantizationStep(Number(event.target.value))}>
            <option value={0}>Off</option>
            <option value={0.05}>0.05</option>
            <option value={0.25}>0.25</option>
            <option value={1}>1.00</option>
          </select>
        </label>
        <label>Inspect MDCT coefficient
          <span>k = {coefficient}</span>
          <input type="range" aria-label="Inspect MDCT coefficient" min="0" max={advance - 1}
            value={coefficient} onChange={(event) => setSelectedCoefficient(Number(event.target.value))} />
        </label>
        <label>Inspect reconstructed sample
          <span>n = {selectedSample}</span>
          <input type="range" aria-label="Inspect reconstructed sample" min="0" max={sampleCount - 1}
            value={selectedSample} onChange={(event) => setSelectedSample(Number(event.target.value))} />
        </label>
      </div>
      <output className="audio-dsp-output" aria-label="MDCT geometry">
        {sampleRateHz / 1000} kHz · window {2 * advance} samples ({2 * advance / sampleRateHz * 1000} ms) · {advance} real coefficients per block ·
        {' '}advance {advance} samples · 50% overlap · one-hop lookahead {advance / sampleRateHz * 1000} ms
      </output>
      <output className="audio-dsp-output" aria-label="MDCT reconstruction">
        In the {sampleCount} retained samples, maximum absolute error {result.maxAbsoluteError.toExponential(3)} FS.
        Selected interval [{current.start}, {end}) uses windows starting at {previous.start} and {current.start}.
        {previous.start < 0 && ' The earlier window uses leading zeros.'}
        {current.start + 2 * advance > sampleCount && ' The later window uses trailing zeros.'}
      </output>
      <div className="audio-dsp-charts">
        <DspPlot title="Adjacent sine windows" xLabel="PCM sample index" yLabel="Window weight"
          xDomain={[previous.start, current.start + 2 * advance - 1]} yDomain={[0, 1]} markerX={selectedSample} series={[
            { label: 'Earlier window', kind: 'input', points: samplePoints(result.weights, previous.start) },
            { label: 'Later window', kind: 'output', points: samplePoints(result.weights, current.start) },
          ]} />
        <DspPlot title="MDCT of the later window" xLabel="Coefficient index" yLabel="Unscaled coefficient"
          xDomain={[0, advance - 1]} yDomain={[-maxCoefficient, maxCoefficient]} markerX={coefficient} stemsFrom={0} series={[
            { label: 'Original coefficient', kind: 'input', points: samplePoints(current.coefficients, 0) },
            ...(quantizationStep ? [{
              label: 'Quantized coefficient', kind: 'output' as const, points: samplePoints(current.codedCoefficients, 0),
            }] : []),
          ]} />
        <DspPlot title="Later block before synthesis weighting" xLabel="PCM sample index" yLabel="Amplitude (FS)"
          xDomain={[current.start, current.start + 2 * advance - 1]} yDomain={[-maxInverse, maxInverse]} markerX={selectedSample} series={[
            { label: 'Analysis-windowed PCM', kind: 'input', points: samplePoints(windowedInput, current.start) },
            { label: 'Inverse MDCT with folded terms', kind: 'output', points: samplePoints(current.inverse, current.start) },
          ]} />
        <DspPlot title="Overlap and sum" xLabel="PCM sample index" yLabel="Amplitude (FS)"
          xDomain={[current.start, current.start + advance - 1]} yDomain={[-maxSample, maxSample]} markerX={selectedSample} series={[
            { label: 'Sum of the two windows', kind: 'output', points: samplePoints(sum, current.start) },
            { label: 'Original PCM', kind: 'input', points: samplePoints(original, current.start) },
            { label: 'Earlier synthesis contribution', kind: 'target', points: samplePoints(previousHalf, current.start) },
            { label: 'Later synthesis contribution', kind: 'secondary', points: samplePoints(currentHalf, current.start) },
          ]} />
      </div>
      <output className="audio-dsp-output" aria-label="MDCT coefficient value">
        Coefficient {coefficient} · {current.coefficients[coefficient].toFixed(5)} before quantization · {current.codedCoefficients[coefficient].toFixed(5)} sent to inverse
      </output>
      <output className="audio-dsp-output" aria-label="MDCT overlap sample">
        Sample {selectedSample} · weights {firstWeight.toFixed(4)} and {secondWeight.toFixed(4)} give w₁² + w₂² = {(firstWeight ** 2 + secondWeight ** 2).toFixed(4)} ·
        {' '}earlier {first.toFixed(6)} FS + later {second.toFixed(6)} FS = {result.reconstructed[selectedSample].toFixed(6)} FS ·
        {' '}input {input[selectedSample].toFixed(6)} FS
      </output>
    </div>
  )
}
