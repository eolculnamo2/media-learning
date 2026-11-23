import { useMemo, useState } from 'react'
import { DspPlot } from './DspPlot'
import { directDft, oneSidedSpectrum } from './dftSpectrum'
import { designBiquad, filterResponse, filterSignal, movingAverage } from './dspModel'

const rate = 8000
const size = 256
const binSpacing = rate / size
const spectrumFloor = -84
const impulseLength = 64
const filterModes = {
  'low-pass': 'Low-pass IIR',
  'high-pass': 'High-pass IIR',
  'band-pass': 'Band-pass IIR',
  'peaking-eq': 'Peaking EQ IIR',
  'moving-average': 'Moving average FIR',
} as const
const signals = {
  'aligned': 'Three bin-centered tones',
  'offset': 'Lowest tone between bins',
  'burst': 'Short tone burst',
} as const
const responseViews = {
  magnitude: 'Magnitude',
  delay: 'Group delay',
} as const
const decibels = (amplitude: number) => 20 * Math.log10(amplitude)
const plotDb = (db: number) => Math.max(spectrumFloor, db)
const fmtDb = (db: number) => db === -Infinity ? '−∞ dB' : `${db.toFixed(2)} dB`

function stimulus(signal: keyof typeof signals) {
  const lowTone = signal === 'offset' ? 265.625 : 250
  return Array.from({ length: size }, (_, index) => {
    const time = index / rate
    if (signal === 'burst') return index >= 48 && index < 68 ? 0.6 * Math.cos(2 * Math.PI * 1000 * time) : 0
    return [lowTone, 1000, 2500].reduce((sum, hz) => sum + 0.25 * Math.cos(2 * Math.PI * hz * time), 0)
  })
}

export function FilterLab() {
  const [mode, setMode] = useState<keyof typeof filterModes>('low-pass')
  const [signal, setSignal] = useState<keyof typeof signals>('aligned')
  const [frequency, setFrequency] = useState(1000)
  const [q, setQ] = useState(Math.SQRT1_2)
  const [gain, setGain] = useState(6)
  const [tapCount, setTapCount] = useState(5)
  const [bin, setBin] = useState(32)
  const [view, setView] = useState<keyof typeof responseViews>('magnitude')
  const [sample, setSample] = useState(0)
  const isFir = mode === 'moving-average'
  const filter = useMemo(
    () => mode === 'moving-average' ? movingAverage(tapCount) : designBiquad(mode, rate, frequency, q, gain),
    [mode, tapCount, frequency, q, gain],
  )
  const input = useMemo(() => stimulus(signal), [signal])
  const inputSpectrum = useMemo(() => oneSidedSpectrum(directDft(input), rate), [input])
  const output = useMemo(() => filterSignal(input, filter), [input, filter])
  const outputSpectrum = useMemo(() => oneSidedSpectrum(directDft(output), rate), [output])
  const impulse = useMemo(
    () => filterSignal(Array.from({ length: impulseLength }, (_, index) => Number(index === 0)), filter),
    [filter],
  )
  const response = useMemo(
    () => inputSpectrum.map(({ frequencyHz }) => filterResponse(filter, rate, frequencyHz)),
    [filter, inputSpectrum],
  )
  const responseAtBin = response[bin]
  const timeMs = (index: number) => index * 1000 / rate
  const waveLimit = Math.max(1, ...output.map(Math.abs)) * 1.04
  const impulseLimit = Math.max(0.1, ...impulse.map(Math.abs)) * 1.08
  const spectrumTop = Math.max(0, ...outputSpectrum.map(({ peakAmplitude }) => Math.ceil(decibels(peakAmplitude) / 6) * 6))
  const responseTop = Math.max(6, ...response.map(({ gainDb }) => Math.ceil(gainDb / 6) * 6))
  const delayValues = response.flatMap(({ groupDelaySamples }) => groupDelaySamples === null ? [] : [groupDelaySamples])
  const delayDomain: [number, number] = [Math.min(-1, Math.floor(Math.min(...delayValues))), Math.max(1, Math.ceil(Math.max(...delayValues)))]
  const inspectHz = inputSpectrum[bin].frequencyHz
  const phase = responseAtBin.phaseRadians === null ? 'undefined at a null' : `${(responseAtBin.phaseRadians * 180 / Math.PI).toFixed(1)}°`
  const delay = responseAtBin.groupDelaySamples === null ? 'undefined at a null'
    : `${responseAtBin.groupDelaySamples.toFixed(2)} samples (${timeMs(responseAtBin.groupDelaySamples).toFixed(3)} ms)`

  return (
    <div className="audio-lab audio-dsp-lab">
      <div className="audio-dsp-controls">
        <label>Filter design
          <select value={mode} onChange={(event) => setMode(event.currentTarget.value as keyof typeof filterModes)}>
            {Object.entries(filterModes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Input signal
          <select value={signal} onChange={(event) => setSignal(event.currentTarget.value as keyof typeof signals)}>
            {Object.entries(signals).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {isFir ? (
          <label>FIR taps <span>{tapCount}</span>
            <input type="range" min={1} max={15} step={2} value={tapCount} onChange={(event) => setTapCount(event.currentTarget.valueAsNumber)} />
          </label>
        ) : (
          <>
            <label>{mode === 'low-pass' || mode === 'high-pass' ? 'Design frequency' : 'Center frequency'} <span>{frequency} Hz</span>
              <input type="range" min={125} max={3750} step={125} value={frequency} onChange={(event) => setFrequency(event.currentTarget.valueAsNumber)} />
            </label>
            <label>Q
              <select value={q} onChange={(event) => setQ(Number(event.currentTarget.value))}>
                {[0.5, Math.SQRT1_2, 1, 2, 4, 8].map((value) => <option key={value} value={value}>{value === Math.SQRT1_2 ? '0.707 (1/√2)' : value}</option>)}
              </select>
            </label>
            {mode === 'peaking-eq' && (
              <label>EQ gain <span>{gain} dB</span>
                <input type="range" min={-18} max={18} value={gain} onChange={(event) => setGain(event.currentTarget.valueAsNumber)} />
              </label>
            )}
          </>
        )}
      </div>
      <p>Modeled mono PCM at 8 kHz. Each record starts with zero filter state and contains 256 samples (32 ms, {binSpacing} Hz bin spacing). The impulse view shows the first {impulseLength} output samples after a unit impulse.</p>
      <div className="audio-dsp-charts">
        <DspPlot title="Waveforms" xLabel="Time (ms)" yLabel="Normalized PCM" xDomain={[0, timeMs(size)]} yDomain={[-waveLimit, waveLimit]}
          series={[
            { label: 'Input', kind: 'input', points: input.map((y, index) => ({ x: timeMs(index), y })) },
            { label: 'Filtered', kind: 'output', points: output.map((y, index) => ({ x: timeMs(index), y })) },
          ]} markerX={timeMs(sample)} />
        <DspPlot title="Impulse response" xLabel="Sample index" yLabel="Output per unit impulse" xDomain={[0, impulseLength - 1]} yDomain={[-impulseLimit, impulseLimit]}
          series={[{ label: 'Filter output', kind: 'output', points: impulse.map((y, x) => ({ x, y })) }]} stemsFrom={0}
          markerX={sample < impulseLength ? sample : undefined} />
      </div>
      <label className="audio-dsp-inspect">Inspect filter sample <span>{sample}</span>
        <input type="range" min={0} max={size - 1} value={sample} onChange={(event) => setSample(event.currentTarget.valueAsNumber)} />
      </label>
      <output className="audio-dsp-output" id="dsp-filter-sample">
        Sample {sample} at {timeMs(sample).toFixed(3)} ms. Input {input[sample].toFixed(4)}, filtered {output[sample].toFixed(4)} normalized PCM.
        {sample < impulseLength && ` Impulse response ${impulse[sample].toFixed(4)}.`}
      </output>
      <div className="audio-dsp-charts">
        <DspPlot title="Measured record spectra" xLabel="Frequency (Hz)" yLabel="Bin peak (dBFS)" xDomain={[0, rate / 2]} yDomain={[spectrumFloor, spectrumTop]}
          series={[
            { label: 'Input DFT', kind: 'input', points: inputSpectrum.map(({ frequencyHz: x, peakAmplitude }) => ({ x, y: plotDb(decibels(peakAmplitude)) })) },
            { label: 'Filtered DFT', kind: 'output', points: outputSpectrum.map(({ frequencyHz: x, peakAmplitude }) => ({ x, y: plotDb(decibels(peakAmplitude)) })) },
          ]} markerX={inspectHz} />
        <DspPlot title="Theoretical filter response" xLabel="Frequency (Hz)" yLabel={view === 'magnitude' ? 'Gain (dB)' : 'Group delay (samples)'} xDomain={[0, rate / 2]}
          yDomain={view === 'magnitude' ? [spectrumFloor, responseTop] : delayDomain}
          series={[{ label: responseViews[view], kind: 'output', points: response.map(({ gainDb, groupDelaySamples }, index) => ({
            x: index * binSpacing,
            y: view === 'magnitude' ? plotDb(gainDb) : groupDelaySamples,
          })) }]} markerX={inspectHz} />
      </div>
      <div className="audio-dsp-controls">
        <label>Inspect frequency bin <span>{bin} · {inspectHz} Hz</span>
          <input type="range" min={0} max={size / 2} value={bin} onChange={(event) => setBin(event.currentTarget.valueAsNumber)} />
        </label>
        <label>Response view
          <select value={view} onChange={(event) => setView(event.currentTarget.value as keyof typeof responseViews)}>
            {Object.entries(responseViews).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <output className="audio-dsp-output" id="dsp-filter-response">
        At {inspectHz} Hz, theoretical gain {fmtDb(responseAtBin.gainDb)}, phase {phase}, group delay {delay}.
        Measured input {decibels(inputSpectrum[bin].peakAmplitude).toFixed(2)} dBFS and output {decibels(outputSpectrum[bin].peakAmplitude).toFixed(2)} dBFS.
      </output>
      <p>The spectrum uses a rectangular window and one-sided peak scaling. Response and spectrum plots display a floor at {spectrumFloor} dB. Moving-average taps add to one, and band-pass gain is unity at the design frequency.</p>
    </div>
  )
}
