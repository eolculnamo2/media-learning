import { useEffect, useMemo, useRef, useState } from 'react'
import { interpolateViridis, scaleLinear, scaleSequential } from 'd3'
import { Link } from 'react-router'
import { AudioSection } from '../../pages/audio/AudioSection'
import { DspPlot } from './DspPlot'
import { analysisWindows, shortTimeSpectrum, transformPresets, transformSignal } from './frequencyTransforms'
import type { AnalysisWindow, TransformPreset } from './frequencyTransforms'
import { audioChapterHref } from './referenceIndex'

const floorDb = -90
const ceilDb = 6
const format = (value: number, digits = 3) => Number(value.toFixed(digits)).toString()
const amplitudeDb = (amplitude: number) => Math.max(floorDb, Math.min(ceilDb, 20 * Math.log10(amplitude)))

function Spectrogram({ analysis, sampleRateHz, hop, frameIndex, binIndex }: {
  analysis: ReturnType<typeof shortTimeSpectrum>
  sampleRateHz: number
  hop: number
  frameIndex: number
  binIndex: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { frames, binSpacingHz } = analysis
  const binCount = frames[0].bins.length
  const height = Math.min(180, binCount)
  const color = scaleSequential([floorDb, ceilDb], interpolateViridis).clamp(true)
  const x = scaleLinear([
    (frames[0].centerSeconds - hop / (2 * sampleRateHz)) * 1000,
    (frames.at(-1)!.centerSeconds + hop / (2 * sampleRateHz)) * 1000,
  ], [0, 100])
  // Ranges include half a bin at each end so the crosshair aligns with bin centers.
  const y = scaleLinear([-binSpacingHz / 2, sampleRateHz / 2 + binSpacingHz / 2], [100, 0])

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const colorScale = scaleSequential([floorDb, ceilDb], interpolateViridis).clamp(true)
    const palette = Array.from({ length: ceilDb - floorDb + 1 }, (_, i) => colorScale(floorDb + i))
    const binsPerRow = binCount / height

    frames.forEach(({ bins }, column) => {
      let start = 0
      for (let row = 0; row < height; row++) {
        const end = Math.round((row + 1) * binsPerRow)
        let maxAmplitude = 0
        for (; start < end; start++) maxAmplitude = Math.max(maxAmplitude, bins[start].peakAmplitude)
        context.fillStyle = palette[Math.min(ceilDb, Math.round(amplitudeDb(maxAmplitude))) - floorDb]
        context.fillRect(column, height - 1 - row, 1, 1)
      }
    })
  }, [binCount, frames, height])

  return (
    <figure className="audio-dsp-figure">
      <figcaption>Spectrogram <span>· bin peak amplitude relative to full scale, in dB</span></figcaption>
      <div className="audio-spectrogram">
        <div className="audio-spectrogram-frequencies" aria-hidden="true">
          {y.ticks(4).filter((hz) => hz >= 0 && hz <= sampleRateHz / 2).map((hz) => (
            <span key={hz} style={{ top: `${y(hz)}%` }}>{hz / 1000}</span>
          ))}
        </div>
        <div className="audio-spectrogram-image">
          <canvas ref={canvas} width={frames.length} height={height}
            role="img" aria-label="Spectrogram of time in milliseconds and frequency in kilohertz. The readout gives the selected frame and bin." />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <line x1={x(frames[frameIndex].centerSeconds * 1000)} x2={x(frames[frameIndex].centerSeconds * 1000)} y1={0} y2={100} />
            <line x1={0} x2={100} y1={y(binIndex * binSpacingHz)} y2={y(binIndex * binSpacingHz)} />
          </svg>
        </div>
        <div className="audio-spectrogram-times" aria-hidden="true">
          {x.ticks(5).map((ms) => <span key={ms} style={{ left: `${x(ms)}%` }}>{ms}</span>)}
        </div>
      </div>
      <div className="audio-spectrogram-key">
        <span style={{ background: `linear-gradient(90deg, ${[-90, -70, -50, -30, -10, 6].map((db) => color(db)).join(', ')})` }} />
        <span>−90 dB floor to +6 dB</span>
      </div>
      {binCount > height && <small>Each displayed row uses the strongest bin in that row. Inspection uses individual bins.</small>}
    </figure>
  )
}

export function FrequencyTransformLabs() {
  const [preset, setPreset] = useState<TransformPreset>('constant')
  const [rate, setRate] = useState(8000)
  const [length, setLength] = useState(256)
  const [padding, setPadding] = useState(1)
  const [window, setWindow] = useState<AnalysisWindow>('rectangular')
  const [hopDivisor, setHopDivisor] = useState(2)
  const [frequency, setFrequency] = useState(1000)
  const [secondFrequency, setSecondFrequency] = useState(1062.5)
  const [amplitude, setAmplitude] = useState(0.75)
  const [secondAmplitude, setSecondAmplitude] = useState(0.5)
  const [selectedFrame, setSelectedFrame] = useState(0)
  const [selectedBin, setSelectedBin] = useState(32)
  const [zoom, setZoom] = useState(false)

  const transformSize = length * padding
  const hop = length / hopDivisor
  const input = useMemo(() => transformSignal({
    preset, length: 8192, sampleRateHz: rate, frequencyHz: frequency,
    secondFrequencyHz: secondFrequency, amplitude, secondAmplitude,
  }), [preset, rate, frequency, secondFrequency, amplitude, secondAmplitude])
  const analysis = useMemo(() => shortTimeSpectrum(input, {
    sampleRateHz: rate, windowLength: length, transformSize, hop, window,
  }), [input, rate, length, transformSize, hop, window])

  const frameIndex = Math.min(selectedFrame, analysis.frames.length - 1)
  const frame = analysis.frames[frameIndex]
  const binIndex = Math.min(selectedBin, frame.bins.length - 1)
  const bin = frame.bins[binIndex]
  // Center the detailed view on the selected bin without losing the DC/Nyquist bounds.
  const lowIndex = zoom ? Math.max(0, Math.min(binIndex - 16, frame.bins.length - 33)) : 0
  const highIndex = zoom ? lowIndex + 32 : frame.bins.length - 1
  const record = input.slice(frame.start, frame.start + length)
  const peak = Math.max(1, ...record.map(Math.abs))
  const waveform = Array.from(record, (value, index) => ({ x: 1000 * index / rate, y: value }))
  const weighted = waveform.map(({ x, y }, index) => ({ x, y: analysis.weights[index] * y }))
  const levels = frame.bins.slice(lowIndex, highIndex + 1).map(({ frequencyHz, peakAmplitude }) => (
    { x: frequencyHz, y: amplitudeDb(peakAmplitude) }
  ))
  const phase = bin.peakAmplitude > 1e-12
    ? `${format(Math.atan2(bin.imaginary, bin.real) * 180 / Math.PI)}°`
    : 'undefined at negligible magnitude'
  const usesSecondTone = preset === 'pair' || preset === 'sweep' || preset === 'transients'
  const usesTone = usesSecondTone || preset === 'constant' || preset === 'harmonics'

  function choosePreset(next: TransformPreset) {
    setPreset(next)
    setFrequency(1000)
    setSecondFrequency(next === 'sweep' ? 3000 : 1062.5)
    setAmplitude(0.75)
    setSecondAmplitude(0.5)
    const targetStart = next === 'impulse' ? 4096 - length / 2 : 0
    setSelectedFrame(Math.round(targetStart / hop))
    setSelectedBin(Math.round(1000 / analysis.binSpacingHz))
  }

  function pickTransform(nextLength: number, nextPadding: number) {
    setLength(nextLength)
    setPadding(nextPadding)
    setSelectedFrame(Math.round(frame.start * hopDivisor / nextLength))
    setSelectedBin(Math.round(bin.frequencyHz / rate * nextLength * nextPadding))
  }

  function inspectionControls(label: string) {
    return (
      <div className="audio-dsp-controls">
        <label>Time frame
          <span>{frameIndex + 1} of {analysis.frames.length}</span>
          <input type="range" aria-label={`${label} time frame`} min="0" max={analysis.frames.length - 1}
            value={frameIndex} onChange={(event) => setSelectedFrame(Number(event.target.value))} />
        </label>
        <label>Frequency bin
          <span>k = {binIndex}</span>
          <input type="range" aria-label={`${label} frequency bin`} min="0" max={frame.bins.length - 1}
            value={binIndex} onChange={(event) => setSelectedBin(Number(event.target.value))} />
        </label>
      </div>
    )
  }

  return (
    <>
      <AudioSection id="fft-lab" title="Measure frequency, magnitude, and phase with an FFT">
        <p>Can you separate two close tones in a short recording? The <strong>discrete Fourier transform (DFT)</strong> measures how strongly a finite record matches a grid of complex sinusoids. With <var>L</var> measured samples, window weights <var>w</var>[<var>n</var>], and an FFT of size <var>N</var> ≥ <var>L</var>, the forward transform here is</p>
        <p className="audio-math"><var>X</var>[<var>k</var>] = Σ<sub><var>n</var> = 0</sub><sup><var>L</var> − 1</sup> <var>x</var>[<var>n</var>] <var>w</var>[<var>n</var>] exp(−2πi<var>kn</var>/<var>N</var>)</p>
        <p>Each bin has real and imaginary components. Its magnitude is √(Re² + Im²), and atan2(Im, Re) gives phase relative to the first sample of the selected record. At a null, phase is undefined. The one-sided display divides magnitude by the sum of the window weights and doubles bins with a distinct negative-frequency partner. This estimates isolated, bin-centered tone amplitude in full-scale units (FS). The level color and vertical axes use 20 log<sub>10</sub>(amplitude / 1 FS). Broadband power and noise density require different normalization. <a href="https://doi.org/10.1109/PROC.1978.10837">Fredric J. Harris, Proceedings of the IEEE 66(1), 1978, §§III–IV</a></p>
        <p>A <strong>fast Fourier transform (FFT)</strong> computes the same DFT coefficients. The radix-2 algorithm used here combines even and odd subtransforms in log<sub>2</sub>(<var>N</var>) stages, each with <var>N</var>/2 pairwise combinations. That is Θ(<var>N</var> log <var>N</var>) work compared with Θ(<var>N</var>²) for the direct sum. At 8 kHz, the default 256-sample record lasts 32 ms and bin 32 is 1,000 Hz. The 0.75 FS cosine gives a real coefficient of 96 and a phase of 0° at that bin with the rectangular window. <a href="https://research.ibm.com/publications/an-algorithm-for-the-machine-calculation-of-complex-fourier-series">Cooley and Tukey, Mathematics of Computation 19, 1965, pp. 297–301</a></p>
        <p>For a 32 ms record, the rectangular window’s main lobe spans 62.5 Hz from its first null on one side to its first null on the other. Hann widens this to 125 Hz and suppresses sidelobes. These widths describe the window response. Practical separation also depends on the tones’ spacing, levels, relative phase, and noise. Appending zeros samples the same response on a denser grid. Collecting more real samples narrows the lobe. <a href="https://doi.org/10.1109/PROC.1978.10837">Harris (1978), Table I and §VI</a></p>
        <div className="audio-panel audio-dsp-lab" aria-label="FFT laboratory">
          <div className="audio-dsp-controls">
            <label>Signal preset
              <select value={preset} onChange={(event) => choosePreset(event.target.value as TransformPreset)}>
                {Object.entries(transformPresets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>Sample rate
              <select value={rate} onChange={(event) => {
                const nextRate = Number(event.target.value)
                setRate(nextRate)
                setFrequency(Math.min(frequency, nextRate / 2 - 0.5))
                setSecondFrequency(Math.min(secondFrequency, nextRate / 2 - 0.5))
                setSelectedBin(Math.round(bin.frequencyHz * transformSize / nextRate))
              }}>
                {[8000, 16000, 48000].map((value) => <option key={value} value={value}>{value / 1000} kHz</option>)}
              </select>
            </label>
            <label>Window length
              <select value={length} onChange={(event) => pickTransform(Number(event.target.value), padding)}>
                {[128, 256, 512, 1024].map((value) => <option key={value} value={value}>{value} samples</option>)}
              </select>
            </label>
            <label>FFT size
              <select value={padding} onChange={(event) => pickTransform(length, Number(event.target.value))}>
                {[1, 2, 4].map((factor) => <option key={factor} value={factor}>{length * factor} bins ({factor}× window length)</option>)}
              </select>
            </label>
            <label>Analysis window
              <select value={window} onChange={(event) => setWindow(event.target.value as AnalysisWindow)}>
                {Object.entries(analysisWindows).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>Spectrogram hop
              <select value={hopDivisor} onChange={(event) => {
                const nextDivisor = Number(event.target.value)
                setHopDivisor(nextDivisor)
                setSelectedFrame(Math.round(frame.start / length * nextDivisor))
              }}>
                <option value={1}>Full window</option><option value={2}>Half window</option><option value={4}>Quarter window</option>
              </select>
            </label>
            {usesTone && <label>{preset === 'sweep' ? 'Start frequency (Hz)' : 'Primary tone (Hz)'}
              <span>{frequency} Hz</span>
              <input type="range" min="0.5" max={rate / 2 - 0.5} step="0.5" value={frequency} onChange={(event) => setFrequency(Number(event.target.value))} />
            </label>}
            {usesSecondTone && <label>{preset === 'sweep' ? 'End frequency (Hz)' : 'Secondary tone (Hz)'}
              <span>{secondFrequency} Hz</span>
              <input type="range" min="0.5" max={rate / 2 - 0.5} step="0.5" value={secondFrequency} onChange={(event) => setSecondFrequency(Number(event.target.value))} />
            </label>}
            <label>{usesTone ? 'Primary amplitude' : 'Signal amplitude'}
              <span>{amplitude} FS</span>
              <input type="range" min="0" max="1" step="0.01" value={amplitude} onChange={(event) => setAmplitude(Number(event.target.value))} />
            </label>
            {(preset === 'pair' || preset === 'harmonics' || preset === 'transients') &&
              <label>{preset === 'harmonics' ? 'Overtone scale' : preset === 'transients' ? 'Attack impulse amplitude' : 'Secondary amplitude'}
                <span>{secondAmplitude} FS</span>
                <input type="range" min="0" max="1" step="0.01" value={secondAmplitude} onChange={(event) => setSecondAmplitude(Number(event.target.value))} />
              </label>}
          </div>
          <output className="audio-dsp-output" aria-label="FFT geometry">
            Bin spacing {format(analysis.binSpacingHz)} Hz · window null-to-null main lobe {format(analysis.mainLobeWidthHz)} Hz ·
            {' '}record {format(length / rate * 1000)} ms · {transformSize - length} appended zeros · coherent gain {format(analysis.coherentGain)}
          </output>
          <div className="audio-dsp-charts">
            <DspPlot title="Selected record" xLabel="Time from window start (ms)" yLabel="Amplitude (FS)"
              xDomain={[0, (length - 1) * 1000 / rate]} yDomain={[-peak, peak]} series={[
                { label: 'Input PCM', kind: 'input', points: waveform },
                { label: 'Windowed PCM', kind: 'output', points: weighted },
              ]} />
            <DspPlot title="One-sided FFT" xLabel="Frequency (Hz)" yLabel="Bin peak (dB relative to FS)"
              xDomain={[lowIndex * analysis.binSpacingHz, highIndex * analysis.binSpacingHz]} yDomain={[floorDb, ceilDb]}
              markerX={bin.frequencyHz} stemsFrom={zoom ? floorDb : undefined} series={[
                { label: 'Window-normalized FFT', kind: 'output', points: levels },
              ]} />
          </div>
          <label className="audio-transform-zoom">
            <input type="checkbox" checked={zoom} onChange={(event) => setZoom(event.target.checked)} /> Zoom to 33 bins around selection
          </label>
          {inspectionControls('FFT')}
          <output className="audio-dsp-output" aria-label="FFT bin inspection">
            Bin {bin.index} · {format(bin.frequencyHz)} Hz · real {format(bin.real, 6)} · imaginary {format(bin.imaginary, 6)} ·
            {' '}phase {phase} · {format(bin.peakAmplitude, 6)} FS peak
          </output>
        </div>
        <p><Link to={audioChapterHref('digital-signal-processing', 'spectrogram')}>Follow the same signal in the spectrogram.</Link> <Link to={audioChapterHref('physics-of-sound', 'harmonics')}>Compare with a spectrum defined by harmonic synthesis.</Link></p>
        <p>Start with 256 real samples at 8 kHz and a rectangular window. Will appending 768 zeros change the bin spacing, the main-lobe width in Hz, or both? Try Close tones with the 256-bin and 1,024-bin FFT sizes, then try 1,024 real samples.</p>
        <details className="audio-exercise">
          <summary>Reveal what 4× zero padding changes</summary>
          <p>The grid changes from 31.25 Hz to 7.8125 Hz, while the main lobe still spans 62.5 Hz. Collecting 1,024 real samples instead narrows that lobe to 15.625 Hz.</p>
        </details>
      </AudioSection>
      <AudioSection id="spectrogram" title="Follow tones and transients in a spectrogram">
        <p>A short-time Fourier transform (STFT) applies the same analysis to successive windows. The spectrogram shows the magnitudes, with one time column per window and each column labeled by the midpoint of its sample support. A smaller hop yields more frequent views of the same length record. A shorter window improves time localization of a transient and broadens its frequency spread. A longer window makes nearby steady tones easier to distinguish but smears a short event across more time. For resynthesis, the inverse frames can be aligned and added using a synthesis window and a gain normalization matched to the analysis window and hop. <a href="https://doi.org/10.1109/PROC.1977.10770">Allen and Rabiner, Proceedings of the IEEE 65(11), 1977, §§II–III</a></p>
        <p>Try the sweep with a short window and a long window. Then compare the impulse, which lights up many frequencies at once, with the harmonic preset’s steady horizontal lines. The labs share settings and selection. They analyze 8,192 synthetic mono samples and display only complete windows. <Link to={audioChapterHref('digital-signal-processing', 'fft-lab')}>Change the signal and analysis settings in the FFT lab.</Link></p>
        <div className="audio-panel audio-dsp-lab" aria-label="Spectrogram laboratory">
          {inspectionControls('Spectrogram')}
          <Spectrogram analysis={analysis} sampleRateHz={rate} hop={hop} frameIndex={frameIndex} binIndex={binIndex} />
          <output className="audio-dsp-output" aria-label="Spectrogram frame inspection">
            Frame {frameIndex + 1} of {analysis.frames.length} · samples {frame.start}–{frame.start + length - 1} · center {format(frame.centerSeconds * 1000)} ms ·
            {' '}hop {hop} samples ({format(hop / rate * 1000)} ms) · {format(bin.frequencyHz)} Hz ·
            {' '}{bin.peakAmplitude === 0 ? '−∞' : format(20 * Math.log10(bin.peakAmplitude), 2)} dB relative to FS
          </output>
        </div>
      </AudioSection>
    </>
  )
}
