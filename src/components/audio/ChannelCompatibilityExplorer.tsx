import { useState } from 'react'
import { compatibilityFaults, compatibilityStages, spatialAssets, spatialEndpoints, traceChannelCompatibility } from './channelCompatibility'
import type { CompatibilityFault, CompatibilityStage, SpatialAsset, SpatialEndpoint } from './channelCompatibility'

export function ChannelCompatibilityExplorer() {
  const [asset, setAsset] = useState<SpatialAsset>('aac')
  const [endpoint, setEndpoint] = useState<SpatialEndpoint>('surround')
  const [fault, setFault] = useState<CompatibilityFault>('healthy')
  const [selected, setSelected] = useState<CompatibilityStage>('configuration')
  const steps = traceChannelCompatibility(asset, endpoint, fault)
  const inspection = steps.find(({ stage }) => stage === selected)!
  const last = steps.find(({ status }) => status === 'Stop') ?? steps[steps.length - 1]

  return (
    <div className="audio-lab audio-spatial-lab">
      <div className="audio-spatial-controls">
        <label>Encoded asset
          <select value={asset} onChange={(event) => setAsset(event.target.value as SpatialAsset)}>
            {Object.entries(spatialAssets).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Requested output
          <select value={endpoint} onChange={(event) => setEndpoint(event.target.value as SpatialEndpoint)}>
            {Object.entries(spatialEndpoints).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Modeled condition
          <select value={fault} onChange={(event) => {
            const condition = event.target.value as CompatibilityFault
            setFault(condition)
            setSelected(condition === 'healthy' ? 'configuration' : condition)
          }}>
            {Object.entries(compatibilityFaults).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <ol className="audio-compatibility-stages">
        {steps.map(({ stage, status }) => (
          <li key={stage}>
            <button type="button" aria-pressed={stage === selected} data-status={status} onClick={() => setSelected(stage)}>
              <span>{compatibilityStages[stage].label}</span><strong>{status}</strong>
            </button>
          </li>
        ))}
      </ol>
      <div className="audio-stage-readout audio-spatial-readout" aria-live="polite">
        <p className="audio-compatibility-outcome">Modeled outcome · {last.status}{last.status === 'Stop' && ` at ${compatibilityStages[last.stage].label}`}</p>
        <p className="audio-compatibility-detail">{compatibilityStages[inspection.stage].label} · {inspection.detail}</p>
        <p>{compatibilityStages[inspection.stage].evidence}</p>
      </div>
    </div>
  )
}
