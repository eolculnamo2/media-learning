import { scaleBand, scaleLinear } from 'd3'
import { useState } from 'react'
import { pcmMemory } from './pcmMemory'
import type { PcmMemoryBacking, PcmMemoryLayout } from './pcmMemory'

const channelPresets = {
  mono: { label: 'Mono', names: ['Mono'] },
  stereo: { label: 'Stereo', names: ['L', 'R'] },
  surround51: { label: '5.1', names: ['L', 'R', 'C', 'LFE', 'Ls', 'Rs'] },
  surround71: { label: '7.1', names: ['L', 'R', 'C', 'LFE', 'Lb', 'Rb', 'Ls', 'Rs'] },
  discrete16: { label: '16 discrete channels', names: Array.from({ length: 16 }, (_, index) => `Ch ${index + 1}`) },
}
type ChannelPreset = keyof typeof channelPresets

export function PcmMemoryInspector() {
  const [preset, setPreset] = useState<ChannelPreset>('stereo')
  const [layout, setLayout] = useState<PcmMemoryLayout>('packed')
  const [backing, setBacking] = useState<PcmMemoryBacking>('shared-buffer')
  const [alignment, setAlignment] = useState(16)
  const [storageBits, setStorageBits] = useState<16 | 24 | 32>(16)
  const [frames, setFrames] = useState(5)
  const [channel, setChannel] = useState(1)
  const [frame, setFrame] = useState(2)
  const { names } = channelPresets[preset]
  const memory = pcmMemory({
    layout, channels: names.length, frames: BigInt(frames), baseByte: 0n, alignmentBytes: BigInt(alignment),
    format: { kind: 'signed', storageBits, validBits: storageBits },
    backing: layout === 'packed' ? 'shared-buffer' : backing,
  })
  const selected = memory.address(BigInt(frame), channel)
  const planes = Array.from({ length: memory.planeCount }, (_, index) => memory.planePointer(index))
  const words = Array.from({ length: frames }, (_, f) => names.map((name, c) => ({
    frame: f, channel: c, name, address: memory.address(BigInt(f), c),
  }))).flat()
  const width = Math.max(440, Math.min(750, 120 + Number(memory.planeBytes) * 9))
  const height = planes.length * 32 + 50
  const x = scaleLinear().domain([0, Number(memory.planeBytes)]).range([81, width - 18])
  const y = scaleBand<number>().domain(planes.map(({ plane }) => plane)).range([26, height - 16]).padding(0.14)
  const wordWidth = x(Number(memory.storageBytes)) - x(0)
  const byteTicks = x.ticks(7)

  return (
    <div className="audio-lab audio-unit-lab audio-pcm-memory">
      <div className="audio-lab-header audio-unit-controls">
        <label>Channel preset
          <select value={preset} onChange={(event) => {
            const next = event.target.value as ChannelPreset
            setPreset(next)
            setChannel(Math.min(channel, channelPresets[next].names.length - 1))
          }}>
            {Object.entries(channelPresets).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Memory layout
          <select value={layout} onChange={(event) => setLayout(event.target.value as PcmMemoryLayout)}>
            <option value="packed">Packed · interleaved</option><option value="planar">Planar</option>
          </select>
        </label>
        <label>Plane backing
          <select value={layout === 'packed' ? 'shared-buffer' : backing} disabled={layout === 'packed'}
            onChange={(event) => setBacking(event.target.value as PcmMemoryBacking)}>
            <option value="shared-buffer">Single backing allocation</option><option value="per-plane-buffer">Separate backing per plane</option>
          </select>
        </label>
        <label>Plane alignment
          <select value={alignment} onChange={(event) => setAlignment(Number(event.target.value))}>
            {[1, 8, 16, 32].map((size) => <option key={size} value={size}>{size} B{size === 1 && ' · tightly stored'}</option>)}
          </select>
        </label>
        <label>Storage width
          <select value={storageBits} onChange={(event) => setStorageBits(Number(event.target.value) as typeof storageBits)}>
            {[16, 24, 32].map((bits) => <option key={bits} value={bits}>{bits} bits/value</option>)}
          </select>
        </label>
        <label>PCM block size
          <select value={frames} onChange={(event) => {
            const count = Number(event.target.value)
            setFrames(count)
            setFrame(Math.min(frame, count - 1))
          }}>
            {[3, 5, 8].map((count) => <option key={count} value={count}>{count} sample frames</option>)}
          </select>
        </label>
      </div>
      <div className="audio-unit-scroll" tabIndex={0} aria-label="PCM plane diagram" role="region">
        <svg className="audio-unit-chart" width={width} height={height} aria-hidden="true">
          <defs>
            <pattern id="audio-memory-padding" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M-1,1 L1,-1 M0,6 L6,0 M5,7 L7,5" className="audio-memory-hatch" />
            </pattern>
          </defs>
          <text x={8} y={15}>Plane byte</text>
          {byteTicks.map((tick) => <text key={tick} x={x(tick)} y={15} textAnchor="middle">{tick}</text>)}
          {planes.map((plane) => (
            <g key={plane.plane} transform={`translate(0 ${y(plane.plane) ?? 0})`}>
              <text x={8} y={y.bandwidth() / 2} dominantBaseline="middle">{plane.plane === 0 && layout === 'packed' ? 'Packed 0' : `P${plane.plane} · ${names[plane.plane]}`}</text>
              {memory.paddingBytes > 0n && <rect className="audio-memory-padding" x={x(Number(memory.planePayload))} height={y.bandwidth()}
                width={x(Number(memory.planeBytes)) - x(Number(memory.planePayload))} fill="url(#audio-memory-padding)"><title>{memory.paddingBytes.toString()} bytes of allocation padding</title></rect>}
              {words.filter(({ address }) => address.pointer.plane === plane.plane).map((word) => {
                const active = word.frame === frame && word.channel === channel
                return (
                  <g key={`${word.frame}:${word.channel}`} className="audio-memory-word" data-selected={active}
                    transform={`translate(${x(Number(word.address.planeOffset))}, 0)`} onClick={() => {
                      setFrame(word.frame)
                      setChannel(word.channel)
                    }}>
                    <rect width={wordWidth} height={y.bandwidth()} rx={2} />
                    {wordWidth >= 21 && <text x={wordWidth / 2} y={y.bandwidth() / 2} dominantBaseline="middle" textAnchor="middle">
                      {layout === 'packed' && wordWidth >= 32 ? `${word.name}·${word.frame}` : word.frame}
                    </text>}
                    <title>Frame {word.frame}, {word.name} · allocation {word.address.pointer.allocationId}, bytes [{word.address.startByte.toString()}, {word.address.endByte.toString()})</title>
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
      </div>
      <ul className="audio-legend">
        <li data-representation="pcm">PCM word</li><li className="audio-unit-legend-padding">Alignment padding</li>
      </ul>
      <div className="audio-stage-readout">
        <div className="audio-unit-controls">
          <label>Frame index
            <select value={frame} onChange={(event) => setFrame(Number(event.target.value))}>
              {Array.from({ length: frames }, (_, index) => <option key={index}>{index}</option>)}
            </select>
          </label>
          <label>Channel index
            <select value={channel} onChange={(event) => setChannel(Number(event.target.value))}>
              {names.map((name, index) => <option key={index} value={index}>{index} · {name}</option>)}
            </select>
          </label>
        </div>
        <p role="status"><strong>Frame {frame}, channel {channel} ({names[channel]})</strong> uses bytes <strong>[{selected.startByte.toString()}, {selected.endByte.toString()})</strong> in allocation {selected.pointer.allocationId}. Plane {selected.pointer.plane} starts at byte {selected.pointer.byteOffset.toString()}. The word starts {selected.planeOffset.toString()} B into that plane.</p>
        <dl className="audio-math">
          <div><dt>Frame stride within plane</dt><dd>{memory.frameStride.toString()} B</dd></div>
          <div><dt>Channel stride</dt><dd>{layout === 'packed' ? `${memory.storageBytes} B in the frame` : 'Use each plane pointer'}</dd></div>
          <div><dt>Plane length</dt><dd>{memory.planeBytes.toString()} B = {memory.planePayload.toString()} B payload + {memory.paddingBytes.toString()} B padding</dd></div>
          <div><dt>Allocation ownership</dt><dd>{memory.allocationCount} {memory.allocationCount === 1 ? 'backing allocation' : 'independent allocations'} · {memory.payloadBytes.toString()} B payload · {memory.reservedBytes.toString()} B reserved</dd></div>
        </dl>
      </div>
    </div>
  )
}
