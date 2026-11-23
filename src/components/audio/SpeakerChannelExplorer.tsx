import { scaleBand, scaleLinear, scalePoint } from 'd3'
import { useState } from 'react'
import { assignChannel, channelPermutation, routeIsAudible, speakerLayouts, waveChannelMask, waveRolesFromMask } from './channelModel'
import type { SpeakerRole } from './channelModel'
import { pcmMemory } from './pcmMemory'
import type { PcmMemoryLayout } from './pcmMemory'

type LayoutName = keyof typeof speakerLayouts

const speakerPositions: Partial<Record<SpeakerRole, [number, number]>> = {
  FL: [-0.5, -0.866], FR: [0.5, -0.866], FC: [0, -1],
  SL: [-0.94, 0.342], SR: [0.94, 0.342], BL: [-0.55, 0.84], BR: [0.55, 0.84],
  LFE: [1.25, -0.86],
}
const speakerX = scaleLinear([-1.4, 1.4], [26, 324])
const speakerY = scaleLinear([-1.2, 1.2], [36, 240])
const valueFor = (role: SpeakerRole) => speakerLayouts.wave71.order.indexOf(role as typeof speakerLayouts.wave71.order[number]) * 1000 + 1000

function SpeakerLayout({ layoutName }: { layoutName: LayoutName }) {
  const layout = speakerLayouts[layoutName]
  const [order, setOrder] = useState<readonly SpeakerRole[]>(layout.order)
  const [routes, setRoutes] = useState(layout.order.map((role) => ({ source: role as SpeakerRole, destination: role as SpeakerRole })))
  const [selected, setSelected] = useState<SpeakerRole>(layout.order[0])
  const [muted, setMuted] = useState<SpeakerRole[]>([])
  const [solo, setSolo] = useState<SpeakerRole | null>(null)
  const [storage, setStorage] = useState<PcmMemoryLayout>('packed')
  const [frame, setFrame] = useState(1)
  const [target, setTarget] = useState<LayoutName>(layoutName)
  const targetLayout = speakerLayouts[target]
  const chosenRoute = routes.find((route) => route.source === selected)!
  const chosenSlot = order.indexOf(selected)
  const routedOrder = order.map((source) => routes.find((route) => route.source === source)!.destination)
  const canonicalSlots = channelPermutation(routedOrder, targetLayout.order)
  const canonical = canonicalSlots.every((slot, index) => index === slot)
  const mask = waveChannelMask(layout.order)
  const compatibleLayouts = Object.entries(speakerLayouts).filter(([, { order }]) => waveChannelMask(order) === mask)
  const memory = pcmMemory({
    channels: order.length, frames: 3n, layout: storage, backing: 'shared-buffer',
    alignmentBytes: 1n, baseByte: 0n, format: { kind: 'signed', storageBits: 16, validBits: 16 },
  })
  const address = memory.address(BigInt(frame), chosenSlot)
  const x = scaleBand<number>(Array.from({ length: Number(memory.reservedBytes / 2n) }, (_, index) => index), [18, 690]).padding(0.06)
  const outX = scalePoint<SpeakerRole>(targetLayout.order, [60, 640]).padding(0.35)
  const words = Array.from({ length: 3 }, (_, f) => order.map((source, slot) => ({
    address: memory.address(BigInt(f), slot), source, frame: f,
  }))).flat()

  function moveSelected(delta: number) {
    const next = [...order]
    const target = chosenSlot + delta
    next[chosenSlot] = order[target]
    next[target] = selected
    setOrder(next)
  }

  function conformOrder() {
    setOrder(canonicalSlots.map((slot) => order[slot]))
  }

  return (
    <>
      <div className="audio-spatial-controls">
        <label>Inspect source slot
          <select aria-label="Inspect source slot" value={selected} onChange={(event) => setSelected(event.target.value as SpeakerRole)}>
            {order.map((source, slot) => <option key={source} value={source}>{slot} · {source} source</option>)}
          </select>
        </label>
        <label>Assign source to speaker
          <select aria-label="Assign source to speaker" value={chosenRoute.destination} onChange={(event) => setRoutes(assignChannel(routes, selected, event.target.value as SpeakerRole))}>
            {layout.order.map((role) => <option key={role}>{role}</option>)}
          </select>
        </label>
        <label>PCM memory
          <select value={storage} onChange={(event) => setStorage(event.target.value as PcmMemoryLayout)}>
            <option value="packed">Packed</option><option value="planar">Planar · contiguous planes</option>
          </select>
        </label>
        <label>Sample frame
          <select value={frame} onChange={(event) => setFrame(Number(event.target.value))}>
            {[0, 1, 2].map((index) => <option key={index}>{index}</option>)}
          </select>
        </label>
        {compatibleLayouts.length > 1 && (
          <label>Target slot order
            <select value={target} onChange={(event) => setTarget(event.target.value as LayoutName)}>
              {compatibleLayouts.map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="audio-spatial-actions">
        <button type="button" onClick={() => moveSelected(-1)} disabled={chosenSlot === 0}>Move earlier</button>
        <button type="button" onClick={() => moveSelected(1)} disabled={chosenSlot === order.length - 1}>Move later</button>
        <button type="button" onClick={conformOrder} disabled={canonical}>Match target order</button>
        <button type="button" aria-label="Mute source" aria-pressed={muted.includes(selected)} onClick={() => setMuted(
          muted.includes(selected) ? muted.filter((source) => source !== selected) : [...muted, selected],
        )}>Mute source</button>
        <button type="button" aria-label="Solo source" aria-pressed={solo === selected} onClick={() => setSolo(solo === selected ? null : selected)}>Solo source</button>
      </div>
      <figure className="audio-spatial-figure">
        <svg className="audio-speaker-map" viewBox="0 0 350 270" aria-hidden="true">
          <text x="175" y="18" textAnchor="middle">Front of room</text>
          <ellipse cx="175" cy="137" rx="112" ry="102" className="audio-gridline" />
          <circle cx="175" cy="137" r="5" className="audio-speaker-listener" />
          <text x="175" y="160" textAnchor="middle">Listener</text>
          {routes.map(({ source, destination }) => {
            const [x, y] = speakerPositions[destination]!
            const audible = routeIsAudible(source, muted, solo)
            return (
              <g key={source} transform={`translate(${speakerX(x)} ${speakerY(y)})`} data-selected={source === selected} data-audible={audible}>
                <rect x="-23" y="-15" width="46" height="30" rx="7" className="audio-speaker-node" />
                <text textAnchor="middle" dominantBaseline="middle">{destination}</text>
              </g>
            )
          })}
        </svg>
        <figcaption>Illustrative positions. Outlined marks show the selected source and destination. Dashed marks indicate silence. LFE has no directional placement in this model.</figcaption>
      </figure>
      <div className="audio-spatial-scroll" role="region" aria-label="Channel memory and routing diagram" tabIndex={0}>
        <svg width="708" height="110" className="audio-spatial-memory" aria-hidden="true">
          <text x="18" y="16">PCM in byte order</text>
          {words.map(({ address, source, frame: wordFrame }) => {
            const start = x(Number(address.startByte / 2n)) ?? 0
            const active = source === selected && wordFrame === frame
            return (
              <g key={address.startByte.toString()} transform={`translate(${start} 23)`} data-selected={active} data-audible={routeIsAudible(source, muted, solo)}>
                <rect width={x.bandwidth()} height="21" rx="4" className="audio-speaker-node" />
                <text x={x.bandwidth() / 2} y="15" textAnchor="middle">{source}</text>
              </g>
            )
          })}
          {order.map((source, slot) => {
            const start = (x(Number(memory.address(BigInt(frame), slot).startByte / 2n)) ?? 0) + x.bandwidth() / 2
            const destination = routedOrder[slot]
            const end = outX(destination) ?? 0
            return (
              <g key={source} data-selected={source === selected} data-audible={routeIsAudible(source, muted, solo)}>
                <line x1={start} y1="45" x2={end} y2="83" className="audio-speaker-wire" />
                <text x={end} y="100" textAnchor="middle">{destination}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="audio-stage-readout audio-spatial-readout">
        <p role="status" className="audio-channel-status">
          Slot {chosenSlot} ({selected} source) → {chosenRoute.destination}, frame {frame}, plane {address.pointer.plane},
          bytes [{address.startByte.toString()}, {address.endByte.toString()}) in allocation 0.
          PCM word {valueFor(selected) + frame} → {routeIsAudible(selected, muted, solo) ? valueFor(selected) + frame : 0} after monitor controls.
        </p>
        <p>Target {targetLayout.convention} order {targetLayout.order.join(', ')}. Destination labels in current memory order {routedOrder.join(', ')}. {canonical ? 'Order matches.' : `Read slots [${canonicalSlots.join(', ')}] to match the target order.`}</p>
        <p>Equivalent WAVE mask <code>0x{mask.toString(16).padStart(8, '0')}</code> expects {waveRolesFromMask(mask).join(', ')} in ascending bit order.</p>
        <p>{solo ? `Soloing ${solo}. ` : ''}{muted.length ? `Muted sources: ${muted.join(', ')}. ` : ''}Mute takes priority over solo. Monitor controls leave the stored PCM words intact.</p>
      </div>
    </>
  )
}

export function SpeakerChannelExplorer() {
  const [layout, setLayout] = useState<LayoutName>('waveBack51')
  const [reset, setReset] = useState(0)
  return (
    <div className="audio-lab audio-spatial-lab">
      <div className="audio-spatial-controls">
        <label>Layout and declared order
          <select value={layout} onChange={(event) => setLayout(event.target.value as LayoutName)}>
            {Object.entries(speakerLayouts).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => setReset(reset + 1)}>Reset speaker lab</button>
      </div>
      <SpeakerLayout key={`${layout}:${reset}`} layoutName={layout} />
    </div>
  )
}
