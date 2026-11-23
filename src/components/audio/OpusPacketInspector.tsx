import { useState } from 'react'
import { scaleLinear } from 'd3'
import { opusPacketExamples } from './opusExamples'
import { makeOpusPacket, opusConfiguration, readOpusPacket, readOpusToc } from './opusPacket'
import type { OpusPacket } from './opusPacket'

const packing = ['One frame', 'Two equal sizes', 'Two explicit/inferred sizes', 'Signaled frame count']

function tryPacket(hex: string) {
  const trimmed = hex.trim()
  if (!trimmed || trimmed.length > 12_288 || !/^(?:[0-9a-fA-F]{2})(?:\s*[0-9a-fA-F]{2})*$/.test(trimmed)) {
    return { error: 'Enter up to 4,096 complete hexadecimal bytes.' }
  }
  const pairs = trimmed.replace(/\s+/g, '').match(/../g) ?? []
  if (pairs.length > 4096) return { error: 'The hex inspector accepts at most 4,096 bytes.' }
  const bytes = Uint8Array.from(pairs, (pair) => Number.parseInt(pair, 16))
  const toc = readOpusToc(bytes[0])
  try {
    return { toc, bytes, packet: readOpusPacket(bytes) }
  } catch (error) {
    return { toc, bytes, error: error instanceof Error ? error.message : String(error) }
  }
}

export function OpusPacketInspector() {
  const [hex, setHex] = useState<string>(opusPacketExamples[0].hex)
  const result = tryPacket(hex)
  return <div className="opus-lab">
    <label>Example
      <select value={opusPacketExamples.some((example) => example.hex === hex) ? hex : ''} onChange={(event) => setHex(event.target.value)}>
        <option value="">Custom packet</option>
        {opusPacketExamples.map((example) => <option key={example.hex} value={example.hex}>{example.label}</option>)}
      </select>
    </label>
    <label>Opus packet hex
      <textarea rows={3} maxLength={12_288} spellCheck={false} value={hex} onChange={(event) => setHex(event.target.value)} />
    </label>
    {result.toc && <div className="opus-toc" aria-label="TOC bits, most significant first">
      <div><span>7–3 · configuration</span><code>{result.toc.config.toString(2).padStart(5, '0')}</code><span>{result.toc.config} · {result.toc.mode} {result.toc.bandwidth}</span></div>
      <div><span>2 · coded channels</span><code>{result.toc.stereo ? '1' : '0'}</code><span>{result.toc.stereo ? 'Stereo' : 'Mono'}</span></div>
      <div><span>1–0 · packing</span><code>{result.toc.code.toString(2).padStart(2, '0')}</code><span>Code {result.toc.code} · {packing[result.toc.code]}</span></div>
    </div>}
    {result.packet && <PacketReadout packet={result.packet} />}
    {result.error && <p className="opus-error" role="status">{result.error}</p>}
    <p className="opus-note">Example frame bytes are placeholders. The inspector validates framing and derives timing from the headers.</p>
  </div>
}

function PacketReadout({ packet }: { packet: OpusPacket }) {
  return <>
    <p className="opus-result" aria-live="polite">
      {packet.frameCount} × {packet.toc.frameTicks / 48} ms = <strong>{packet.durationTicks / 48} ms</strong> · {packet.durationTicks.toLocaleString('en-US')} ticks at 48 kHz
    </p>
    <div className="opus-table-scroll" tabIndex={0} role="region" aria-label="Parsed Opus packet byte ranges">
      <table>
        <thead><tr><th scope="col">Parsed field</th><th scope="col">Byte range [start, end)</th><th scope="col">Length</th></tr></thead>
        <tbody>
          <tr><th scope="row">TOC</th><td>[0, 1)</td><td>1 B</td></tr>
          {packet.toc.code === 3 && <tr><th scope="row">Count and flags</th><td>[1, 2)</td><td>{packet.vbr ? 'VBR' : 'CBR'}</td></tr>}
          {packet.paddingLength && <tr><th scope="row">Padding length field</th><td>[{packet.paddingLength.start}, {packet.paddingLength.end})</td><td>{packet.paddingLength.end - packet.paddingLength.start} B</td></tr>}
          {packet.frameLengths.map(({ start, end }, index) => <tr key={start}><th scope="row">Frame {index + 1} length field</th><td>[{start}, {end})</td><td>{end - start} B</td></tr>)}
          {packet.frames.map(({ start, end }, index) => <tr key={index}><th scope="row">Frame {index + 1}</th><td>[{start}, {end})</td><td>{end - start} B</td></tr>)}
          {packet.paddingBytes > 0 && <tr><th scope="row">Padding</th><td>[{packet.byteLength - packet.paddingBytes}, {packet.byteLength})</td><td>{packet.paddingBytes} B{!packet.paddingIsZero && ' · nonzero encoder padding'}</td></tr>}
        </tbody>
      </table>
    </div>
  </>
}

export function OpusAggregationLab() {
  const [config, setConfig] = useState(31)
  const [frames, setFrames] = useState(3)
  const [variable, setVariable] = useState(false)
  const [stereo, setStereo] = useState(true)
  const [padding, setPadding] = useState(false)
  const current = opusConfiguration(config)
  const maxFrames = 5760 / current.frameTicks
  const frameCount = Math.min(frames, maxFrames)
  const sizes = Array.from({ length: frameCount }, (_, index) => 12 + (variable ? index * 3 : 0))
  const packet = readOpusPacket(makeOpusPacket(config, stereo, sizes, padding ? 12 : 0))
  const time = scaleLinear([0, 5760], [0, 600])
  const bytes = scaleLinear([0, packet.byteLength], [0, 600])
  return <div className="opus-lab">
    <div className="opus-controls">
      <label>TOC configuration
        <select value={config} onChange={(event) => { const value = Number(event.target.value); setConfig(value); setFrames(Math.min(frameCount, 5760 / opusConfiguration(value).frameTicks)) }}>
          {Array.from({ length: 32 }, (_, index) => {
            const option = opusConfiguration(index)
            return <option key={index} value={index}>{index} · {option.mode} · {option.bandwidth} · {option.frameTicks / 48} ms</option>
          })}
        </select>
      </label>
      <label>Frames per packet · {frameCount}
        <input type="range" min={1} max={maxFrames} value={frameCount} onChange={(event) => setFrames(Number(event.target.value))} />
      </label>
      <label className="opus-checkbox"><input type="checkbox" checked={stereo} onChange={(event) => setStereo(event.target.checked)} /> Coded stereo</label>
      <label className="opus-checkbox"><input type="checkbox" checked={variable} onChange={(event) => setVariable(event.target.checked)} /> Unequal frame bytes</label>
      <label className="opus-checkbox"><input type="checkbox" checked={padding} onChange={(event) => setPadding(event.target.checked)} /> Add 12 padding bytes</label>
    </div>
    <p className="opus-result" aria-live="polite">Code {packet.toc.code} · {packet.durationTicks / 48} ms of audio · {packet.byteLength} packet bytes</p>
    <p className="opus-note">Time on a fixed 0–120 ms scale</p>
    <svg className="opus-chart" viewBox="0 0 600 28" aria-hidden="true">
      <rect width={600} height={28} className="opus-track" />
      {packet.frames.map((_, index) => <rect key={index} x={time(index * current.frameTicks)} width={time(current.frameTicks)} height={28} className="opus-pcm opus-segment" />)}
    </svg>
    <p className="opus-note">Bytes across this packet</p>
    <svg className="opus-chart" viewBox="0 0 600 28" aria-hidden="true">
      <rect width={bytes(packet.headerBytes)} height={28} className="opus-metadata" />
      {packet.frames.map(({ start, end }) => <rect key={start} x={bytes(start)} width={bytes(end - start)} height={28} className="opus-payload opus-segment" />)}
      {packet.paddingBytes > 0 && <rect x={bytes(packet.byteLength - packet.paddingBytes)} width={bytes(packet.paddingBytes)} height={28} className="opus-trim" />}
    </svg>
    <ul className="opus-legend">
      <li className="opus-key-metadata">{packet.headerBytes} B framing</li>
      <li className="opus-key-payload">{sizes.reduce((sum, size) => sum + size, 0)} B coded frame placeholders</li>
      <li className="opus-key-trim">{packet.paddingBytes} B padding</li>
    </ul>
  </div>
}
