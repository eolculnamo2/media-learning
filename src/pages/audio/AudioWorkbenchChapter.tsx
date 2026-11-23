import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { throughputFormats } from '../../components/audio/audioPerformanceModel'
import { videoClockRates } from '../../components/audio/audioTimingModel'
import {
  workbenchCodecs, workbenchLayouts, workbenchNumericBounds, workbenchPresets, workbenchRates, workbenchSignals, workbenchViews,
} from '../../components/audio/audioWorkbenchConfig'
import type { WorkbenchConfig, WorkbenchView } from '../../components/audio/audioWorkbenchConfig'
import { buildAudioWorkbench, frameRangeText, workbenchLimits } from '../../components/audio/audioWorkbenchModel'
import type { WorkbenchSelection } from '../../components/audio/audioWorkbenchModel'
import { WorkbenchPanel } from '../../components/audio/audioWorkbenchViews'
import { AudioSection } from './AudioSection'
import './DigitalSignalProcessingChapter.css'
import './AudioEngineeringLab.css'

type Preset = keyof typeof workbenchPresets
const firstSelection: WorkbenchSelection = { kind: 'source', index: 0 }
const numericLabels = {
  durationMs: 'Source duration (ms)',
  kbps: 'Encoded payload bitrate (kb/s)',
  timescale: 'Audio media time base (ticks/s)',
  segmentMs: 'Segment target (ms)',
  delay: 'Leading delay (frames per clip)',
  padding: 'Minimum ending padding (frames per clip)',
  driftPpm: 'Device rate error (ppm)',
  deviceFrames: 'Device ring capacity (PCM frames)',
} as const

function Choice({ label, name, value, options, set }: {
  label: string; name: string; value: string | number; options: ReadonlyArray<readonly [string | number, string]>;
  set: (value: string) => void
}) {
  return <label>{label}
    <select name={name} value={value} onChange={event => set(event.target.value)}>
      {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
  </label>
}

function Workbench() {
  const [preset, setPreset] = useState<Preset>('aac')
  const [custom, setCustom] = useState(false)
  const [config, setConfig] = useState<WorkbenchConfig>(workbenchPresets.aac.config)
  const [view, setView] = useState<WorkbenchView>('waveform')
  const [channel, setChannel] = useState(0)
  const [selection, setSelection] = useState<WorkbenchSelection>(firstSelection)
  const result = useMemo(() => {
    try {
      return { model: buildAudioWorkbench(config), error: null }
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return { model: null, error: error.message }
    }
  }, [config])

  function loadPreset(id: Preset) {
    setPreset(id)
    setCustom(false)
    setConfig(workbenchPresets[id].config)
    setChannel(0)
    setSelection(firstSelection)
  }

  function update(next: Partial<WorkbenchConfig>) {
    setCustom(true)
    setConfig(current => ({ ...current, ...next }))
    if (next.layout !== undefined) setChannel(0)
    setSelection(firstSelection)
  }

  function setCodec(codec: WorkbenchConfig['codec']) {
    const rateHz = codec === 'opus' || (codec === 'aac' && config.rateHz > 96000) ? 48000 : config.rateHz
    const layout = codec !== 'pcm' && config.layout === 'contribution' ? 'stereo' : config.layout
    update({
      codec, layout, rateHz, timescale: codec === 'opus' ? 48000 : config.timescale,
      unitFrames: codec === 'pcm' ? 256 : codec === 'aac' ? 1024 : 960,
      delay: codec === 'pcm' ? 0 : codec === 'aac' ? 1024 : 312,
      padding: 0,
    })
  }

  const model = result.model
  const links = model?.links(selection)
  const activeView = workbenchViews.find(candidate => candidate.id === view)!
  return (
    <div className="audio-engineering-lab audio-workbench" aria-label="Audio engineering workbench">
      <div className="audio-engineering-controls">
        <Choice label="Preset" name="workbenchPreset" value={custom ? 'custom' : preset}
          options={[...(custom ? [['custom', 'Custom'] as const] : []), ...Object.entries(workbenchPresets).map(([id, item]) => [id, item.title] as const)]}
          set={value => { if (value !== 'custom') loadPreset(value as Preset) }} />
        <button type="button" onClick={() => loadPreset(preset)}>Reset preset</button>
      </div>
      <details className="audio-workbench-settings">
        <summary>Signal, codec, timing and device settings</summary>
        <div className="audio-engineering-controls">
          <Choice label="PCM sample rate (Hz)" name="workbenchRate" value={config.rateHz}
            options={workbenchRates.filter(rate => config.codec === 'opus' ? rate === 48000 : config.codec === 'pcm' || rate <= 96000).map(rate => [rate, String(rate)])}
            set={value => update({ rateHz: Number(value) })} />
          <Choice label="Channel layout and count" name="workbenchLayout" value={config.layout}
            options={Object.entries(workbenchLayouts).filter(([id]) => id !== 'contribution' || config.codec === 'pcm').map(([id, item]) => [id, item.label])}
            set={value => update({ layout: value as WorkbenchConfig['layout'] })} />
          <Choice label="PCM storage format" name="workbenchFormat" value={config.format}
            options={Object.entries(throughputFormats).map(([id, item]) => [id, item.title])}
            set={value => update({ format: value as WorkbenchConfig['format'] })} />
          <Choice label="Memory packing" name="workbenchMemory" value={config.memory} options={ [['packed', 'Packed'], ['planar', 'Planar']] }
            set={value => update({ memory: value as WorkbenchConfig['memory'] })} />
          <Choice label="Signal" name="workbenchSignal" value={config.signal} options={Object.entries(workbenchSignals)}
            set={value => update({ signal: value as WorkbenchConfig['signal'] })} />
          <Choice label="Codec / block mapping" name="workbenchCodec" value={config.codec}
            options={Object.entries(workbenchCodecs).map(([id, item]) => [id, item.label])}
            set={value => setCodec(value as WorkbenchConfig['codec'])} />
          <Choice label="Frame setting" name="workbenchFrame" value={config.unitFrames} options={Object.entries(workbenchCodecs[config.codec].units)}
            set={value => update({ unitFrames: Number(value) })} />
          <Choice label="Video frame rate (fps)" name="workbenchVideo" value={config.videoRate}
            options={Object.keys(videoClockRates).map(rate => [rate, rate])} set={value => update({ videoRate: value as WorkbenchConfig['videoRate'] })} />
          <Choice label="Clip count" name="workbenchClips" value={config.clips} options={[[1, 'One clip'], [2, 'Two independent clips']]}
            set={value => update({ clips: value === '1' ? 1 : 2 })} />
          {(Object.entries(numericLabels) as Array<[keyof typeof numericLabels, string]>).map(([key, title]) => {
            const [min, max] = workbenchNumericBounds[key]
            return <label key={key}>{title}<input type="number" name={key} min={min} max={max} step={1}
              disabled={key === 'kbps' && config.codec === 'pcm'}
              value={Number.isFinite(config[key]) ? config[key] : ''} onChange={event => update({ [key]: event.target.valueAsNumber })} /></label>
          })}
        </div>
      </details>
      {result.error && <p role="alert">{result.error}</p>}
      {model && links && <>
        <p className="audio-workbench-summary">{model.sourceFrames.toString()} source frames · {model.channels.length} channels · {model.config.rateHz} Hz · {model.totalUnits.toString()} units · {model.segmentCount.toString()} segments</p>
        <div className="audio-engineering-controls">
          <Choice label="Inspected PCM channel" name="workbenchChannel" value={channel}
            options={model.channels.map((role, index) => [index, role])}
            set={value => { setChannel(Number(value)); if (selection.kind === 'bin') setSelection(firstSelection) }} />
        </div>
        <div className="audio-workbench-selection" aria-live="polite">
          <strong>Shared selection</strong>
          <p>{links.sourcePoint !== undefined && `Source frame ${links.sourcePoint}. `}
            {selection.kind === 'unit' && 'Access unit selected. '}
            {selection.kind === 'segment' && 'Segment selected. '}
            {selection.kind === 'clip' && `Clip ${selection.index + 1} selected. `}
            {selection.kind === 'bin' && `Spectrum bin ${selection.index} describes a window. `}
            {selection.kind === 'callback' && `Device callback ${selection.index} links to the latency budget. `}
            {links.selectedUnit && `Unit ${links.selectedUnit.index} maps to decoded frames ${frameRangeText(links.selectedUnit.decoded)}. `}
            {links.selectedSegment && `Segment ${links.selectedSegment.index} covers units ${frameRangeText(links.selectedSegment.units)}. `}
            {links.sourcePoint === undefined && links.sourceRanges.length > 0 && `Retained source ${links.sourceRanges.map(frameRangeText).join(' and ')}. `}
            {links.selectedUnit && !links.selectedUnit.source && 'This unit contains no retained source frames. '}
          </p>
        </div>
        <nav className="audio-workbench-views" aria-label="Linked workbench views">
          {workbenchViews.map(({ id, label }) => <button type="button" key={id} name={id} aria-pressed={view === id}
            aria-controls="audio-workbench-panel" onClick={() => setView(id)}>{label}</button>)}
        </nav>
        <div id="audio-workbench-panel" aria-label={activeView.label} role="region">
          <h3>{activeView.label}</h3>
          <WorkbenchPanel view={view} read={() => ({ model, selection, channel, select: setSelection })} />
        </div>
      </>}
    </div>
  )
}

export default function AudioWorkbenchChapter() {
  return (
    <>
      <AudioSection id="audio-workbench" title="Follow one configuration through the audio stack">
        <p>At 48 kHz, source frame 0 of the default AAC preset follows 1024 priming frames. It therefore maps to zero-based access unit 1 and decoded frame 1024. The media time is 1024/48000 s. After trimming, that source frame starts presentation at 0 s.</p>
        <Workbench />
      </AudioSection>
      <AudioSection id="audio-workbench-mappings" title="Read the links and their coordinate systems">
        <p>Use a source PCM frame to trace an exact value through memory and into the retained part of a modeled unit. Selecting an entire unit or segment gives a half-open source range where any programme survives trim. The model keeps sample positions exact and derives media ticks by rounding absolute boundaries to nearest, with ties to even. A very coarse time base can give distinct frames the same tick.</p>
        <p>FFT bins describe their analysis window. The queue shows a finite synthetic producer and callback trace at the selected PCM rate and buffer capacity. Queue events carry counts and deadlines, so they link to timing budgets while source sample identity stays with the source and codec views.</p>
        <p>For AAC and Opus, the laboratory creates packet metadata and bitrate-derived byte ranges without running an encoder. The flat table and fragment runs use independent synthetic address spaces. The PCM view computes storage words, while all packet payloads and container file images are absent. Format controls configure model inputs independently of whether a specific encoder or player supports the combination.</p>
        <p>Only the current panel is rendered. Each waveform uses up to {workbenchLimits.plotFrames} frames, neighboring unit and fragment tables use up to {workbenchLimits.tableEntries} rows each, and the playback trace retains up to {workbenchLimits.callbacks} callbacks. Counts and segment lookup cover the configured duration.</p>
        <p><Link to="/audio/audio-inside-iso-bmff-and-mp4#mp4-timing-and-indexes">Reconstruct a flat MP4 sample</Link> · <Link to="/audio/fragmented-mp4-and-cmaf-audio">Inspect fragment metadata</Link> · <Link to="/audio/audio-failure-modes-and-diagnostics#audio-fault-bench">Diagnose simulated failures</Link></p>
        <p><a href="https://www.rfc-editor.org/rfc/rfc6716#section-3">RFC 6716 §3 Opus frame packing</a> · <a href="https://www.w3.org/TR/2026/NOTE-mse-byte-stream-format-isobmff-20261109/">W3C ISO BMFF Byte Stream Format, 9 November 2026</a> · <a href="https://github.com/PortAudio/portaudio/blob/v19.7.0/include/portaudio.h">PortAudio v19.7.0 callback contract</a></p>
        <details>
          <summary>Predict what happens to the first unit when leading discard becomes zero</summary>
          <p>In the AAC default, unit 0 covers decoded frames [0, 1024). With zero leading discard, source frame 0 maps into unit 0. The packet DTS still starts at tick 0. The presentation origin moves relative to the decode origin because its trim changes.</p>
        </details>
      </AudioSection>
    </>
  )
}
