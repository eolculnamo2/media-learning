import { useState } from 'react'
import { line, scaleLinear } from 'd3'
import {
  combinePressureTones, harmonicComponents, harmonicPressureAt, harmonicShapes, maximumHarmonic, pressureMarkers,
  pressureOscillator, soundPressureLevelDb, soundWaveUnits, waveformMarkers,
} from './soundModel'
import type { HarmonicComponent, HarmonicShape, PressureTone, WaveformMarker } from './soundModel'
import type { SoundPreview } from './useSoundPreview'

interface Trace {
  label: string
  style: 'primary' | 'secondary' | 'result'
  pressureAt: (seconds: number) => number
}

type Marker = ReturnType<typeof pressureMarkers>
type PreviewName = NonNullable<SoundPreview['active']>

const plotWidth = 560
const plotLeft = 59
const plotRight = 539
const plotTop = 15
const plotBottom = 139

function displayNumber(value: number, digits = 3) {
  return Number(value.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits })
}

function PressurePlot({ traces, windowSeconds, maxPressurePa, label, marker }: {
  traces: readonly Trace[]
  windowSeconds: number
  maxPressurePa: number
  label: string
  marker?: Marker
}) {
  const time = scaleLinear([0, windowSeconds * 1000], [plotLeft, plotRight])
  const pressure = scaleLinear([-maxPressurePa, maxPressurePa], [plotBottom, plotTop])
  const points = Array.from({ length: 761 }, (_, index) => windowSeconds * index / 760)
  return (
    <figure className="audio-sound-figure">
      <ul className="audio-sound-key">
        {traces.map(({ label, style }) => <li key={style} data-trace={style}>{label}</li>)}
        {marker && <li data-trace="marker">Selected markers</li>}
      </ul>
      <div className="audio-sound-plot-wrap" tabIndex={0} role="region" aria-label="Time plot">
        <svg className="audio-sound-plot" viewBox={`0 0 ${plotWidth} 177`} role="img" aria-label={label}>
          {time.ticks(5).map((tick) => (
            <g key={tick}>
              <line className="audio-sound-grid" x1={time(tick)} x2={time(tick)} y1={plotTop} y2={plotBottom} />
              <text x={time(tick)} y={plotBottom + 15} textAnchor="middle">{displayNumber(tick)}</text>
            </g>
          ))}
          {pressure.ticks(4).map((tick) => (
            <g key={tick}>
              <line className="audio-sound-grid" data-zero={tick === 0} x1={plotLeft} x2={plotRight} y1={pressure(tick)} y2={pressure(tick)} />
              <text x={plotLeft - 8} y={pressure(tick)} textAnchor="end" dominantBaseline="middle">{tick}</text>
            </g>
          ))}
          <text transform="translate(16 79) rotate(-90)" textAnchor="middle">Pressure (Pa)</text>
          <text x={(plotLeft + plotRight) / 2} y={172} textAnchor="middle">Time (ms)</text>
          {traces.map(({ style, pressureAt }) => {
            const path = line<number>().x((seconds) => time(seconds * 1000)).y((seconds) => pressure(pressureAt(seconds)))
            return <path className="audio-sound-trace" data-trace={style} key={style} d={path(points) ?? undefined} />
          })}
          {marker && (
            <g className="audio-sound-markers" data-trace="marker">
              <line x1={time(marker.firstSeconds * 1000)} x2={time(marker.secondSeconds * 1000)} y1={pressure(marker.pressurePa)} y2={pressure(marker.pressurePa)} />
              {[marker.firstSeconds, marker.secondSeconds].map((seconds) => (
                <circle key={seconds} cx={time(seconds * 1000)} cy={pressure(marker.pressurePa)} r={4} />
              ))}
            </g>
          )}
        </svg>
      </div>
    </figure>
  )
}

function LabRange({ label, unit, value, min, max, step, onChange }: {
  label: string
  unit?: string
  value: number
  min: number
  max: number
  step: number
  onChange: (next: number) => void
}) {
  const shownValue = `${displayNumber(value)}${unit ? ` ${unit}` : ''}`
  return (
    <label>
      {label} <span className="audio-sound-control-value" aria-hidden="true">{shownValue}</span>
      <input type="range" min={min} max={max} step={step} aria-label={label} value={value} aria-valuetext={shownValue}
        onChange={(event) => onChange(event.target.valueAsNumber)} />
    </label>
  )
}

function PreviewControls({ preview, name, pressureAt }: {
  preview: SoundPreview
  name: PreviewName
  pressureAt: (seconds: number) => number
}) {
  return (
    <div className="audio-sound-preview">
      <button type="button" disabled={preview.active === name} onClick={() => void preview.play(name, pressureAt)}>Play {name} preview</button>
      <button type="button" disabled={preview.active !== name} aria-label={`Stop ${name} preview`} onClick={preview.stop}>Stop</button>
      <span role="status">{preview.status?.name === name ? preview.status.message : ''}</span>
    </div>
  )
}

const defaultTone: PressureTone = { frequencyHz: 500, peakPressurePa: 1, phaseDegrees: 0 }

export function WaveformLab({ preview }: { preview: SoundPreview }) {
  const [tone, setTone] = useState(defaultTone)
  const [markerKind, setMarkerKind] = useState<WaveformMarker>('Period')
  const { periodSeconds, wavelengthMeters } = soundWaveUnits(tone.frequencyHz)
  const marker = pressureMarkers(tone, markerKind)
  const pressureAt = pressureOscillator(tone)
  const rms = tone.peakPressurePa / Math.SQRT2
  const spl = soundPressureLevelDb(rms)
  return (
    <div className="audio-lab audio-sound-lab">
      <div className="audio-sound-controls">
        <LabRange label="Frequency" unit="Hz" min={100} max={1000} step={10} value={tone.frequencyHz}
          onChange={(frequencyHz) => setTone({ ...tone, frequencyHz })} />
        <LabRange label="Peak pressure" unit="Pa" min={0} max={2} step={0.05} value={tone.peakPressurePa}
          onChange={(peakPressurePa) => setTone({ ...tone, peakPressurePa })} />
        <LabRange label="Initial phase" unit="°" min={0} max={360} step={5} value={tone.phaseDegrees}
          onChange={(phaseDegrees) => setTone({ ...tone, phaseDegrees })} />
        <label>Waveform markers
          <select value={markerKind} onChange={(event) => setMarkerKind(event.target.value as WaveformMarker)}>
            {waveformMarkers.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <PressurePlot traces={[{ label: 'Modeled pressure', style: 'primary', pressureAt }]} label="Modeled sine pressure versus time over two periods"
        maxPressurePa={2} windowSeconds={2 * periodSeconds} marker={tone.peakPressurePa > 0 ? marker : undefined} />
      <dl className="audio-math">
        <div><dt>Period</dt><dd>{displayNumber(periodSeconds * 1000)} ms</dd></div>
        <div><dt>Wavelength at 343 m/s</dt><dd>{displayNumber(wavelengthMeters)} m</dd></div>
        <div><dt>Modeled pressure level</dt><dd>{displayNumber(rms)} Pa RMS · {Number.isFinite(spl) ? displayNumber(spl, 1) : '−∞'} dB SPL</dd></div>
      </dl>
      <output className="audio-sound-output">
        {tone.peakPressurePa > 0
          ? `${markerKind === 'Period' ? 'Rising zero crossings' : markerKind} at ${displayNumber(marker.firstSeconds * 1000)} and ${displayNumber(marker.secondSeconds * 1000)} ms. Spacing ${displayNumber(marker.spacingSeconds * 1000)} ms at ${displayNumber(marker.pressurePa)} Pa.`
          : 'Pressure is zero throughout. There are no isolated peaks or crossings.'}
      </output>
      <PreviewControls preview={preview} name="waveform" pressureAt={pressureAt} />
    </div>
  )
}

const mixFrequencyHz = 500
const mixPresets = {
  Constructive: { peakA: 1, peakB: 1, phaseB: 0, ratioB: 1 },
  Destructive: { peakA: 1, peakB: 0.5, phaseB: 180, ratioB: 1 },
  'Phase cancellation': { peakA: 1, peakB: 1, phaseB: 180, ratioB: 1 },
  'Two frequencies': { peakA: 1, peakB: 0.5, phaseB: 0, ratioB: 1.5 },
}
type MixPreset = keyof typeof mixPresets

export function SuperpositionLab({ preview }: { preview: SoundPreview }) {
  const [settings, setSettings] = useState(mixPresets.Constructive)
  const [preset, setPreset] = useState<MixPreset | ''>('Constructive')
  function changeSettings(next: typeof settings) {
    setSettings(next)
    setPreset('')
  }
  const { peakA, peakB, phaseB, ratioB } = settings
  const frequencyBHz = mixFrequencyHz * ratioB
  const mix = combinePressureTones(
    { frequencyHz: mixFrequencyHz, peakPressurePa: peakA, phaseDegrees: 0 },
    { frequencyHz: frequencyBHz, peakPressurePa: peakB, phaseDegrees: phaseB },
  )
  return (
    <div className="audio-lab audio-sound-lab">
      <div className="audio-sound-controls">
        <label>Mix preset
          <select value={preset} onChange={(event) => {
            const nextPreset = event.target.value as MixPreset
            setPreset(nextPreset)
            setSettings(mixPresets[nextPreset])
          }}>
            <option disabled value="">Custom</option>
            {Object.keys(mixPresets).map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <LabRange label="Tone A peak" unit="Pa" min={0} max={2} step={0.05} value={peakA}
          onChange={(peak) => changeSettings({ ...settings, peakA: peak })} />
        <LabRange label="Tone B peak" unit="Pa" min={0} max={2} step={0.05} value={peakB}
          onChange={(peak) => changeSettings({ ...settings, peakB: peak })} />
        <LabRange label="Tone B initial phase" unit="°" min={0} max={360} step={5} value={phaseB}
          onChange={(phase) => changeSettings({ ...settings, phaseB: phase })} />
        <label>Tone B frequency
          <select value={ratioB} onChange={(event) => changeSettings({ ...settings, ratioB: Number(event.target.value) })}>
            {[1, 1.5, 2].map((ratio) => <option key={ratio} value={ratio}>{mixFrequencyHz * ratio} Hz</option>)}
          </select>
        </label>
      </div>
      <PressurePlot traces={[
        { label: `Tone A · ${mixFrequencyHz} Hz`, style: 'primary', pressureAt: mix.pressureAAt },
        { label: `Tone B · ${frequencyBHz} Hz`, style: 'secondary', pressureAt: mix.pressureBAt },
        { label: 'Sum', style: 'result', pressureAt: mix.pressureAt },
      ]} label="Both modeled tones and their pressure sum over four cycles of tone A" maxPressurePa={4} windowSeconds={4 / mixFrequencyHz} />
      <output className="audio-sound-output">
        {mix.peakPa !== undefined ? `Resultant peak ${displayNumber(mix.peakPa)} Pa · ` : 'Relative phase changes over time · '}
        Sum over the displayed interval {displayNumber(mix.wholeCycleRmsPa)} Pa RMS.
      </output>
      <PreviewControls preview={preview} name="mix" pressureAt={mix.pressureAt} />
    </div>
  )
}

function ConfiguredSpectrum({ components, selected, onSelect }: {
  components: readonly HarmonicComponent[]
  selected: number
  onSelect: (harmonic: number) => void
}) {
  const frequency = scaleLinear([0, components[components.length - 1].frequencyHz], [plotLeft, plotRight - 8])
  const magnitude = scaleLinear([0, 1.35], [plotBottom, plotTop])
  return (
    <figure className="audio-sound-figure">
      <figcaption>Configured harmonic components</figcaption>
      <div className="audio-sound-plot-wrap" tabIndex={0} role="region" aria-label="Frequency plot">
        <svg className="audio-sound-plot audio-sound-spectrum" viewBox={`0 0 ${plotWidth} 177`} role="img"
          aria-label="Configured harmonic component peak pressures by frequency. Use the inspected harmonic control for values.">
          {frequency.ticks(5).map((tick) => (
            <g key={tick}>
              <line className="audio-sound-grid" x1={frequency(tick)} x2={frequency(tick)} y1={plotTop} y2={plotBottom} />
              <text x={frequency(tick)} y={plotBottom + 15} textAnchor="middle">{displayNumber(tick)}</text>
            </g>
          ))}
          {magnitude.ticks(3).map((tick) => (
            <g key={tick}>
              <line className="audio-sound-grid" data-zero={tick === 0} x1={plotLeft} x2={plotRight} y1={magnitude(tick)} y2={magnitude(tick)} />
              <text x={plotLeft - 8} y={magnitude(tick)} textAnchor="end" dominantBaseline="middle">{tick}</text>
            </g>
          ))}
          <text transform="translate(16 79) rotate(-90)" textAnchor="middle">Peak (Pa)</text>
          <text x={(plotLeft + plotRight) / 2} y={172} textAnchor="middle">Frequency (Hz)</text>
          {components.map(({ harmonic, frequencyHz, sineCoefficientPa }) => {
            const peak = Math.abs(sineCoefficientPa)
            const x = frequency(frequencyHz)
            return (
              <g key={harmonic} className="audio-sound-harmonic" data-trace={harmonic === selected ? 'secondary' : 'result'}
                data-selected={harmonic === selected} onClick={() => onSelect(harmonic)}>
                <title>{`Harmonic ${harmonic} · ${frequencyHz} Hz · ${displayNumber(peak, 5)} Pa peak`}</title>
                <rect x={x - 10} y={plotTop} width={20} height={plotBottom - plotTop + 5} />
                <line x1={x} x2={x} y1={magnitude(peak)} y2={plotBottom} />
                <circle cx={x} cy={magnitude(peak)} r={harmonic === selected ? 5 : 3} />
              </g>
            )
          })}
        </svg>
      </div>
    </figure>
  )
}

export function HarmonicLab({ preview }: { preview: SoundPreview }) {
  const [shape, setShape] = useState<HarmonicShape>('Square')
  const [fundamental, setFundamental] = useState(250)
  const [highest, setHighest] = useState(9)
  const [selected, setSelected] = useState(3)
  const components = harmonicComponents(shape, fundamental, highest)
  const inspected = components[selected - 1]
  const inspectPressureAt = (seconds: number) => harmonicPressureAt([inspected], seconds)
  const pressureAt = (seconds: number) => harmonicPressureAt(components, seconds)
  const coefficient = inspected.sineCoefficientPa
  return (
    <div className="audio-lab audio-sound-lab">
      <div className="audio-sound-controls">
        <label>Wave shape
          <select value={shape} onChange={(event) => setShape(event.target.value as HarmonicShape)}>
            {harmonicShapes.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <LabRange label="Fundamental" unit="Hz" min={100} max={400} step={10} value={fundamental} onChange={setFundamental} />
        <LabRange label="Highest harmonic" min={1} max={maximumHarmonic} step={1} value={highest}
          onChange={(next) => {
            setHighest(next)
            setSelected(Math.min(selected, next))
          }} />
        <label>Inspected harmonic
          <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
            {components.map(({ harmonic, frequencyHz }) => <option key={harmonic} value={harmonic}>{harmonic} · {frequencyHz} Hz</option>)}
          </select>
        </label>
      </div>
      <div className="audio-sound-harmonics">
        <PressurePlot traces={[
          { label: 'Synthesized sum', style: 'result', pressureAt },
          { label: `Harmonic ${selected}`, style: 'secondary', pressureAt: inspectPressureAt },
        ]} label={`Synthesized pressure and harmonic ${selected} over two fundamental periods`} maxPressurePa={1.5} windowSeconds={2 / fundamental} />
        <ConfiguredSpectrum components={components} selected={selected} onSelect={setSelected} />
      </div>
      <output className="audio-sound-output">
        Harmonic {selected} · {inspected.frequencyHz} Hz · {displayNumber(Math.abs(coefficient), 5)} Pa peak.
        {' '}{coefficient === 0 ? 'Absent in this recipe.' : `Sine coefficient ${displayNumber(coefficient, 5)} Pa (${coefficient < 0 ? 180 : 0}° phase).`}
        {' '}{components.filter(({ sineCoefficientPa }) => sineCoefficientPa !== 0).length} active components.
      </output>
      <PreviewControls preview={preview} name="harmonics" pressureAt={pressureAt} />
    </div>
  )
}
