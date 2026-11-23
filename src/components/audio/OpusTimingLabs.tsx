import { useState } from 'react'
import { scaleLinear } from 'd3'
import { opusGranuleTimeline, opusLossTrace, opusSeekPlan } from './opusTimeline'
import type { OpusArrival } from './opusTimeline'

export function OpusTrimLab() {
  const [preSkip, setPreSkip] = useState(312)
  const [tail, setTail] = useState(648)
  const [initial, setInitial] = useState(0)
  const [seek, setSeek] = useState(5200)
  const packetTicks = Array<number>(5).fill(960)
  const result = opusGranuleTimeline([
    { granule: BigInt(initial + 4800), eos: false, packetTicks },
    { granule: BigInt(initial + 9600 - tail), eos: true, packetTicks },
  ], BigInt(preSkip))
  const seekOffset = Math.min(seek, Number(result.presentedTicks) - 1)
  const plan = opusSeekPlan(result, result.initialPcmPosition + BigInt(seekOffset))
  const x = scaleLinear([initial, initial + 9600], [0, 640])
  return <div className="opus-lab">
    <div className="opus-controls">
      <label>Pre-skip · {preSkip} ticks
        <input type="range" min={0} max={1920} value={preSkip} onChange={(event) => setPreSkip(Number(event.target.value))} />
      </label>
      <label>Final padding · {tail} ticks
        <input type="range" min={0} max={960} value={tail} onChange={(event) => setTail(Number(event.target.value))} />
      </label>
      <label>Initial granule
        <select value={initial} onChange={(event) => setInitial(Number(event.target.value))}>
          <option value={0}>0 · original start</option>
          <option value={4800}>4,800 · cropped start</option>
        </select>
      </label>
      <label>Seek from first playable PCM sample · {seekOffset} ticks
        <input type="range" min={0} max={Number(result.presentedTicks) - 1} value={seekOffset} onChange={(event) => setSeek(Number(event.target.value))} />
      </label>
    </div>
    <svg className="opus-chart" viewBox="0 0 640 68" aria-hidden="true">
      {result.packets.map(({ start, end }) => <rect key={start.toString()} x={x(Number(start))} width={x(Number(end)) - x(Number(start))} height={25} className="opus-pcm opus-segment" />)}
      <rect width={x(initial + preSkip)} height={25} className="opus-trim" />
      <rect x={x(Number(result.presentedEnd))} width={640 - x(Number(result.presentedEnd))} height={25} className="opus-trim" />
      <rect x={x(Number(plan.decodeStart))} y={32} width={x(Number(plan.targetGranule)) - x(Number(plan.decodeStart))} height={18} className="opus-metadata" />
      <line x1={x(Number(plan.targetGranule))} x2={x(Number(plan.targetGranule))} y1={0} y2={58} className="opus-cursor" />
      <text x={3} y={66}>start</text>
      <text x={637} y={66} textAnchor="end">decoded end</text>
    </svg>
    <ul className="opus-legend"><li className="opus-key-pcm">Presented PCM</li><li className="opus-key-trim">Startup and end trim</li><li className="opus-key-metadata">Discard while seeking</li></ul>
    <dl className="opus-readout" aria-live="polite">
      <div><dt>Modeled first audio page granule</dt><dd>{initial + 4800}</dd></div>
      <div><dt>Modeled EOS granule</dt><dd>{result.presentedEnd.toString()}</dd></div>
      <div><dt>Presented PCM interval</dt><dd>[{result.initialPcmPosition.toString()}, {result.endPcmPosition.toString()})</dd></div>
      <div><dt>Exact duration</dt><dd>{result.presentedTicks.toString()}/48,000 s</dd></div>
      <div><dt>Seek decode start</dt><dd>Packet {plan.packetIndex + 1}, granule {plan.decodeStart.toString()}{plan.useStreamStart && ' · stream start'}</dd></div>
      <div><dt>Seek target and discard</dt><dd>Granule {plan.targetGranule.toString()} · discard {plan.discardTicks.toString()} ticks</dd></div>
    </dl>
  </div>
}

const arrivals: Record<string, OpusArrival[]> = {
  isolated: ['received', 'lost', 'received', 'received', 'received', 'received'],
  burst: ['received', 'lost', 'lost', 'received', 'received', 'received'],
  silence: ['received', 'dtx', 'dtx', 'received', 'lost', 'received'],
}

export function OpusLossLab() {
  const [scenario, setScenario] = useState('isolated')
  const [fec, setFec] = useState(true)
  const [wait, setWait] = useState(true)
  const trace = opusLossTrace(arrivals[scenario], fec, wait ? 1 : 0)
  const x = scaleLinear([0, trace.length], [0, 600])
  return <div className="opus-lab">
    <div className="opus-controls">
      <label>RTP arrival pattern
        <select value={scenario} onChange={(event) => setScenario(event.target.value)}>
          <option value="isolated">Isolated loss</option>
          <option value="burst">Two-packet burst loss</option>
          <option value="silence">DTX followed by a loss</option>
        </select>
      </label>
      <label className="opus-checkbox"><input type="checkbox" checked={fec} onChange={(event) => setFec(event.target.checked)} /> Sender includes in-band FEC</label>
      <label className="opus-checkbox"><input type="checkbox" checked={wait} onChange={(event) => setWait(event.target.checked)} /> Allow one 20 ms interval of lookahead</label>
    </div>
    <svg className="opus-chart" viewBox="0 0 600 58" aria-hidden="true">
      {trace.map((slot) => <g key={slot.index} transform={`translate(${x(slot.index)} 0)`}>
        <rect width={x(1)} height={32} className={`opus-segment ${slot.recovery === 'Original' ? 'opus-pcm' : slot.recovery === 'FEC' ? 'opus-metadata' : slot.recovery === 'PLC' ? 'opus-fault' : 'opus-trim'}`} />
        <text x={x(1) / 2} y={54} textAnchor="middle">{slot.index * 20} ms</text>
      </g>)}
    </svg>
    <ul className="opus-legend"><li className="opus-key-pcm">Original</li><li className="opus-key-metadata">FEC</li><li className="opus-key-fault">PLC</li><li className="opus-key-trim">Comfort noise</li></ul>
    <div className="opus-table-scroll" role="region" aria-label="Illustrative RTP recovery decisions" tabIndex={0}>
      <table aria-live="polite">
        <thead><tr><th scope="col">Interval</th><th scope="col">Media clock / RTP ticks</th><th scope="col">Sent sequence</th><th scope="col">Delivery</th><th scope="col">Playout decision</th></tr></thead>
        <tbody>{trace.map((slot) => <tr key={slot.index}>
          <th scope="row">{slot.index * 20} ms</th><td>{slot.timestamp}</td><td>{slot.sequence ?? '—'}</td>
          <td>{slot.arrival === 'dtx' ? 'Suppressed' : slot.arrival === 'lost' ? 'Lost' : 'Received'}</td>
          <td>{slot.recovery}{slot.recoveredFrom !== null && ` from the ${slot.recoveredFrom * 20} ms packet`}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="opus-note">Modeled decisions use one 20 ms packet per interval, a fixed network schedule and previous-interval FEC only. The lab generates no PCM.</p>
  </div>
}
