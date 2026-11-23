import { useState } from 'react'
import { scaleLinear } from 'd3'
import { audioContainerAnatomies, locateAnatomyRegions } from './containerAnatomyModel'
import type { RegionKind } from './containerAnatomyModel'

const kindLabels: Record<RegionKind, string> = {
  header: 'Structure / framing',
  config: 'Configuration',
  timing: 'Timing',
  payload: 'Media payload',
  directory: 'Index / directory',
}

export function AudioContainerAnatomy() {
  const [formatIndex, setFormatIndex] = useState(0)
  const [regionIndex, setRegionIndex] = useState(0)
  const format = audioContainerAnatomies[formatIndex]
  const regions = locateAnatomyRegions(format.regions)
  const selected = regions[regionIndex]
  const byteLength = regions[regions.length - 1].end
  const x = scaleLinear([0, byteLength], [12, 628])

  return <div className="audio-container-lab">
    <div className="audio-container-controls">
      <label>Format
        <select value={formatIndex} onChange={(event) => { setFormatIndex(Number(event.target.value)); setRegionIndex(0) }}>
          {audioContainerAnatomies.map(({ id, name }, index) => <option key={id} value={index}>{name}</option>)}
        </select>
      </label>
      <label>Focus byte region
        <select value={regionIndex} onChange={(event) => setRegionIndex(Number(event.target.value))}>
          {regions.map(({ label, start, end }, index) => <option key={label} value={index}>{label} · [{start}, {end})</option>)}
        </select>
      </label>
    </div>
    <p><strong>Modeled layout.</strong> {format.example}</p>
    <svg className="audio-container-chart" viewBox="0 0 640 72" aria-hidden="true">
      {regions.map(({ label, start, end, kind }, index) => <rect key={label} className={`audio-container-${kind}`}
        x={x(start)} y={16} width={x(end) - x(start)} height={24} opacity={regionIndex === index ? 1 : .5} />)}
      <rect x={x(selected.start)} y={11} width={x(selected.end) - x(selected.start)} height={34} className="audio-container-cursor" />
      <text x={12} y={65}>0 B</text><text x={628} y={65} textAnchor="end">{byteLength} B</text>
    </svg>
    <ul className="audio-container-legend">
      {Object.entries(kindLabels).map(([kind, label]) => <li key={kind} className={`audio-container-${kind}`}>{label}</li>)}
    </ul>
    <div className="audio-container-readout" aria-live="polite">
      <p><strong>{selected.label}</strong> · bytes [{selected.start}, {selected.end}) · {selected.end - selected.start} B · {kindLabels[selected.kind]}</p>
      <p>{selected.detail}</p>
    </div>
    <dl className="audio-container-facts">
      <div><dt>Timing</dt><dd>{format.timing}</dd></div>
      <div><dt>Seek and byte lookup</dt><dd>{format.seek}</dd></div>
    </dl>
    <ul className="audio-container-sources">
      {format.sources.map(([title, href]) => <li key={href}><a href={href}>{title}</a></li>)}
    </ul>
  </div>
}
