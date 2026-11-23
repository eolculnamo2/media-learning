import { useState } from 'react'
import { analyzeHeadroom, compareEqualPeak } from './audioQualityModel'
import { DspPlot } from './DspPlot'

const fixed = (value: number) => value.toFixed(3)
const db = (value: number) => value === -Infinity ? '−∞' : fixed(value)
const samplePoints = (samples: readonly number[]) => samples.map((y, x) => ({ x, y }))

export function EqualPeakLab() {
  const [peak, setPeak] = useState(0.8)
  const [activeFrames, setActiveFrames] = useState(4)
  const [frame, setFrame] = useState(0)
  const { sine, square, pulse, levels } = compareEqualPeak(peak, activeFrames)
  const labels = ['Cosine', 'Square', 'Pulse']

  return <div className="audio-lab audio-dsp-lab" aria-label="Equal-peak comparison">
    <div className="audio-dsp-controls">
      <label>Common sample peak <span>{peak.toFixed(2)}</span>
        <input name="commonPeak" type="range" min="0.05" max="1" step="0.05" value={peak} onChange={(event) => setPeak(event.target.valueAsNumber)} />
      </label>
      <label>Active pulse frames <span>{activeFrames} of 16</span>
        <input name="activeFrames" type="range" min="1" max="16" value={activeFrames} onChange={(event) => setActiveFrames(event.target.valueAsNumber)} />
      </label>
      <label>Inspect frame <span>{frame}</span>
        <input name="energyFrame" type="range" min="0" max="15" value={frame} onChange={(event) => setFrame(event.target.valueAsNumber)} />
      </label>
    </div>
    <DspPlot title="Equal peak across three PCM windows" xLabel="Frame index" yLabel="Normalized amplitude"
      xDomain={[0, 15]} yDomain={[-1, 1]} markerX={frame}
      series={[
        { label: 'Cosine', kind: 'input', points: samplePoints(sine) },
        { label: 'Square', kind: 'output', points: samplePoints(square) },
        { label: 'Pulse', kind: 'target', points: samplePoints(pulse) },
      ]} />
    <table className="audio-dsp-products audio-quality-levels">
      <caption>Sample peak and unweighted energy measures for each 16-frame window</caption>
      <thead><tr><th scope="col">Shape</th><th scope="col">Sample at {frame}</th><th scope="col">Peak dBFS</th><th scope="col">RMS</th><th scope="col">RMS dBFS</th></tr></thead>
      <tbody>{levels.map((level, index) => <tr key={labels[index]}>
        <th scope="row">{labels[index]}</th><td>{fixed([sine, square, pulse][index][frame])}</td>
        <td>{db(level.peakDbfs)}</td><td>{fixed(level.rms)}</td><td>{db(level.rmsDbfs)}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

export function HeadroomLab() {
  const [gain, setGain] = useState(0)
  const [mix, setMix] = useState(0)
  const [phase, setPhase] = useState(0)
  const [bits, setBits] = useState(16)
  const [frame, setFrame] = useState(0)
  const result = analyzeHeadroom(gain, mix, phase, bits)
  const sample = result.samples[frame]
  const extent = Math.max(1.2, 1.05 * result.quarterGridPeak)
  const reset = () => { setGain(0); setMix(0); setPhase(0); setBits(16); setFrame(0) }

  return <div className="audio-lab audio-dsp-lab" aria-label="Clipping and headroom simulator">
    <div className="audio-dsp-controls">
      <label>Bus gain <span>{gain} dB</span>
        <input name="busGain" type="range" min="-24" max="12" step="0.5" value={gain} onChange={(event) => setGain(event.target.valueAsNumber)} />
      </label>
      <label>Second tone mix <span>{(100 * mix).toFixed(0)}%</span>
        <input name="secondMix" type="range" min="0" max="1" step="0.05" value={mix} onChange={(event) => setMix(event.target.valueAsNumber)} />
      </label>
      <label>Second tone phase <span>{phase}°</span>
        <input name="secondPhase" type="range" min="0" max="360" step="5" value={phase} onChange={(event) => setPhase(event.target.valueAsNumber)} />
      </label>
      <label>Integer output
        <select name="outputBits" value={bits} onChange={(event) => setBits(Number(event.target.value))}>
          <option value={16}>Signed 16-bit PCM</option><option value={24}>Signed 24-bit PCM</option>
        </select>
      </label>
      <label>Inspect frame <span>{frame}</span>
        <input name="clippingFrame" type="range" min="0" max={result.samples.length - 1} value={frame} onChange={(event) => setFrame(event.target.valueAsNumber)} />
      </label>
    </div>
    <button type="button" onClick={reset}>Reset headroom controls</button>
    <div className="audio-dsp-charts">
      <DspPlot title="Float bus and full-scale boundaries" xLabel="Frame position" yLabel="Normalized amplitude"
        xDomain={[0, 11]} yDomain={[-extent, extent]} markerX={frame}
        series={[
          { label: 'Fixture at 4× grid', kind: 'input', points: result.quarterGrid.map(({ frame: x, mixed: y }) => ({ x, y })) },
          { label: 'Float samples', kind: 'output', points: samplePoints(result.samples.map(({ mixed }) => mixed)) },
          { label: '+1 boundary', kind: 'target', points: [{ x: 0, y: 1 }, { x: 11, y: 1 }] },
          { label: '−1 boundary', kind: 'target', points: [{ x: 0, y: -1 }, { x: 11, y: -1 }] },
        ]} />
      <DspPlot title="Two integer conversion policies" xLabel="Frame index" yLabel="Normalized code"
        xDomain={[0, 11]} yDomain={[-1.1, 1.1]} markerX={frame}
        series={[
          { label: 'Saturating conversion', kind: 'output', points: samplePoints(result.samples.map(({ saturated }) => saturated.normalized)) },
          { label: 'Hypothetical wrap overflow', kind: 'secondary', points: samplePoints(result.samples.map(({ wrapped }) => wrapped)) },
        ]} />
    </div>
    <p className="audio-dsp-output" role="status">Sample peak {db(result.sampleLevel.peakDbfs)} dBFS · Sample headroom {db(-result.sampleLevel.peakDbfs)} dB ·
      {' '}Simplified 4× fixture peak {db(result.quarterGridDbfs)} dB re 1 · {result.clippedFrames} of {result.samples.length} integer samples saturated.</p>
    <p className="audio-dsp-output" role="status">Frame {frame} · Inputs {fixed(sample.first)} and {fixed(sample.second)} · Float sum after gain {fixed(sample.mixed)} ·
      {' '}Rounded code {sample.roundedCode.toLocaleString('en-US')} · Saturated {sample.saturated.code.toLocaleString('en-US')} · Wrapped {sample.wrappedCode.toLocaleString('en-US')}</p>
  </div>
}
