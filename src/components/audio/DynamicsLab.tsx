import { useMemo, useState } from 'react'
import { DspPlot } from './DspPlot'
import { compressorEnvelope, compressorTransferDb } from './dspModel'
import type { CompressorSettings } from './dspModel'

const envelopeRateHz = 1000
const inputLevels = Array.from({ length: 900 }, (_, ms) => {
  if (ms >= 150 && ms < 162) return -2
  if (ms >= 260 && ms < 550) return -8
  return -36
})
const defaults: CompressorSettings = { thresholdDb: -18, ratio: 4, kneeDb: 0, attackMs: 30, releaseMs: 120, makeupDb: 0 }
const compressorControls = [
  { key: 'thresholdDb', label: 'Threshold', min: -48, max: 0, unit: 'dBFS' },
  { key: 'ratio', label: 'Ratio', min: 1, max: 20, unit: ':1' },
  { key: 'kneeDb', label: 'Knee width', min: 0, max: 24, unit: 'dB' },
  { key: 'attackMs', label: 'Attack', min: 0, max: 160, unit: 'ms' },
  { key: 'releaseMs', label: 'Release', min: 0, max: 400, unit: 'ms' },
  { key: 'makeupDb', label: 'Makeup gain', min: -12, max: 18, unit: 'dB' },
] as const

export function DynamicsLab() {
  const [settings, setSettings] = useState(defaults)
  const [inputDb, setInputDb] = useState(-6)
  const [time, setTime] = useState(150)
  const envelope = useMemo(() => compressorEnvelope(inputLevels, envelopeRateHz, settings), [settings])
  const levelAtTime = envelope[time]
  const levelDomain: [number, number] = [-72, 20]
  const staticInputs = Array.from({ length: 61 }, (_, index) => index - 60)
  const staticPoint = compressorTransferDb(inputDb, settings)

  return (
    <div className="audio-lab audio-dsp-lab">
      <div className="audio-dsp-controls">
        {compressorControls.map(({ key, label, min, max, unit }) => (
          <label key={key}>{label} <span>{settings[key]}{unit === ':1' ? unit : ` ${unit}`}</span>
            <input type="range" min={min} max={max} value={settings[key]}
              onChange={(event) => {
                const value = event.currentTarget.valueAsNumber
                setSettings((current) => ({ ...current, [key]: value }))
              }} />
          </label>
        ))}
      </div>
      <div className="audio-trace-controls"><button type="button" onClick={() => {
        setSettings(defaults)
        setInputDb(-6)
        setTime(150)
      }}>Reset compressor</button></div>
      <p>The modeled peak detector receives one level per millisecond. A 12 ms transient at −2 dBFS precedes a longer −8 dBFS plateau. Output levels above 0 dBFS show potential overload at a full-scale output boundary.</p>
      <div className="audio-dsp-charts">
        <div>
          <DspPlot title="Steady-state transfer" xLabel="Input (dBFS)" yLabel="Output (dBFS)" xDomain={[-60, 0]} yDomain={levelDomain}
            series={[
              { label: 'Unity', kind: 'input', points: staticInputs.map((x) => ({ x, y: x })) },
              { label: 'After makeup', kind: 'output', points: staticInputs.map((x) => ({ x, y: compressorTransferDb(x, settings) })) },
            ]} markerX={inputDb} />
          <label className="audio-dsp-inspect">Inspect input level <span>{inputDb} dBFS</span>
            <input type="range" min={-60} max={0} value={inputDb} onChange={(event) => setInputDb(event.currentTarget.valueAsNumber)} />
          </label>
          <output className="audio-dsp-output" id="dsp-transfer">
            At {inputDb} dBFS input, steady output {staticPoint.toFixed(2)} dBFS after makeup.
          </output>
        </div>
        <DspPlot title="Input and output envelopes" xLabel="Time (ms)" yLabel="Level (dBFS)" xDomain={[0, inputLevels.length - 1]} yDomain={levelDomain}
          series={[
            { label: 'Input', kind: 'input', points: envelope.map(({ inputDb: y }, x) => ({ x, y })) },
            { label: 'Output', kind: 'output', points: envelope.map(({ outputDb: y }, x) => ({ x, y })) },
          ]} markerX={time} />
      </div>
      <DspPlot title="Gain reduction over time" xLabel="Time (ms)" yLabel="Gain before makeup (dB)" xDomain={[0, inputLevels.length - 1]} yDomain={[-48, 2]}
        series={[
          { label: 'Target gain', kind: 'target', points: envelope.map(({ targetGainDb: y }, x) => ({ x, y })) },
          { label: 'Applied gain', kind: 'output', points: envelope.map(({ gainDb: y }, x) => ({ x, y })) },
        ]} markerX={time} />
      <label className="audio-dsp-inspect">Inspect compressor time <span>{time} ms</span>
        <input type="range" min={0} max={inputLevels.length - 1} value={time} onChange={(event) => setTime(event.currentTarget.valueAsNumber)} />
      </label>
      <output className="audio-dsp-output" id="dsp-envelope">
        At {time} ms, input {levelAtTime.inputDb} dBFS, target gain {levelAtTime.targetGainDb.toFixed(2)} dB,
        applied gain {levelAtTime.gainDb.toFixed(2)} dB before makeup, and output {levelAtTime.outputDb.toFixed(2)} dBFS.
      </output>
    </div>
  )
}
