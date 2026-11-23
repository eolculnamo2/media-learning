import { useState } from 'react'
import { formatDecimal, formatFraction, multiplyRational, rational } from '../../data/exactRational'
import { alignmentPolicies, audioSegment, audioSwitch, switchTargets } from './audioStreamingModel'
import { videoClockRates } from './audioTimingModel'
import type { VideoClockRate } from './audioTimingModel'
import { DspPlot } from './DspPlot'

const policyKeys = Object.keys(alignmentPolicies) as (keyof typeof alignmentPolicies)[]
const toNumber = (value: ReturnType<typeof rational>) => Number(value.numerator) / Number(value.denominator)
const milliseconds = (value: ReturnType<typeof rational>) => formatDecimal(multiplyRational(value, rational(1000n)), 4)

export function SegmentAlignmentLab() {
  const [policy, setPolicy] = useState<keyof typeof alignmentPolicies>('cumulative')
  const [videoRate, setVideoRate] = useState<VideoClockRate>('30000/1001')
  const [segment, setSegment] = useState(1)
  const [restart, setRestart] = useState(false)
  const [horizon, setHorizon] = useState(12)
  const restartAt = restart ? 5n : undefined
  const current = audioSegment(BigInt(segment), policy, videoRate, restartAt)
  const rows = Array.from({ length: 5 }, (_, index) => {
    const number = Math.max(1, segment - 2) + index
    return { number, ...audioSegment(BigInt(number), policy, videoRate, restartAt) }
  })
  const indexes = [...new Set(Array.from({ length: 121 }, (_, index) => Math.round(horizon * index / 120)))]
  const audioSeries = policyKeys.map((key, index) => ({
    kind: (['input', 'target', 'output'] as const)[index],
    label: alignmentPolicies[key],
    points: indexes.map(value => ({
      x: value, y: value === 0 ? 0 : 1000 * toNumber(audioSegment(BigInt(value), key, videoRate).error),
    })),
  }))
  const videoSeries = {
    kind: 'secondary' as const, label: 'Nearest video frame',
    points: indexes.map(value => ({
      x: value, y: value === 0 ? 0 : 1000 * (toNumber(audioSegment(BigInt(value), policy, videoRate).videoEnd) - 2 * value),
    })),
  }
  const bound = Math.max(20, ...audioSeries.flatMap(series => series.points.map(point => Math.abs(point.y))))
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>Audio boundary policy<select value={policy} onChange={event => setPolicy(event.target.value as keyof typeof alignmentPolicies)}>
        {policyKeys.map(key => <option key={key} value={key}>{alignmentPolicies[key]}</option>)}
      </select></label>
      <label>Video frame rate<select value={videoRate} onChange={event => setVideoRate(event.target.value as VideoClockRate)}>
        {Object.keys(videoClockRates).map(rate => <option key={rate}>{rate}</option>)}
      </select></label>
      <label>Inspect segment<input type="number" min="1" max="100000" value={segment} onChange={event => setSegment(Math.min(100000, Math.max(1, Math.trunc(event.target.valueAsNumber || 1))))} /></label>
      <label>Plot horizon (segments)<select value={horizon} onChange={event => setHorizon(Number(event.target.value))}>
        <option>12</option><option>120</option><option>1800</option>
      </select></label>
      <label>Restart media clock at segment 5<input type="checkbox" checked={restart} onChange={event => setRestart(event.target.checked)} /></label>
    </div>
    <DspPlot title="Boundary error relative to the 2-second grid" xLabel="Segment number" yLabel="Error (ms)"
      xDomain={[0, horizon]} yDomain={[-bound, bound]} series={[...audioSeries, videoSeries]} />
    <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Segment boundaries">
      <table className="audio-timeline-table">
        <thead><tr><th>Segment</th><th>Target end (s)</th><th>Audio end (s)</th><th>Video end (s)</th><th>AAC units</th><th>Duration (ticks)</th><th>Audio error (ms)</th><th>tfdt (ticks)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.number} aria-current={row.number === segment ? 'true' : undefined}>
          <th scope="row">{row.number}</th><td>{row.targetEnd.toString()}</td><td>{formatFraction(row.audioEnd)}</td>
          <td>{formatFraction(row.videoEnd)} (frame {row.videoFrame.toString()})</td><td>{row.unitCount.toString()}</td>
          <td>{row.durationTicks.toString()}</td><td>{milliseconds(row.error)}</td><td>{row.tfdt.toString()}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>Segment {segment} uses PCM frames [{current.globalStart.toString()}, {current.globalEnd.toString()}) on the continuous presentation grid. Its decode start plus the mapping offset is {current.tfdt.toString()} + {current.mappingOffset.toString()} ticks.</p>
    <dl className="audio-timeline-details">
      <dt>DASH SegmentTimeline · timescale 48000</dt>
      <dd>{current.startsNewTimeline && 'New Period with prior presentation duration. '}<code>{`<S t="${current.tfdt}" d="${current.durationTicks}"/>`}</code></dd>
      <dt>HLS media playlist · duration rounded to six decimals</dt>
      <dd>{current.startsNewTimeline && <><code>#EXT-X-DISCONTINUITY</code><br /></>}<code>{`#EXTINF:${formatDecimal(current.duration, 6)},`}</code><br /><code>{`audio-${segment}.m4s`}</code></dd>
    </dl>
  </div>
}

const descriptions = { bitrate: 'AAC bitrate', rate: 'AAC sample rate', codec: 'AAC to Opus', layout: 'Stereo AAC to 5.1 AAC' }

export function RepresentationSwitchLab() {
  const [target, setTarget] = useState<keyof typeof switchTargets>('bitrate')
  const [offset, setOffset] = useState(0)
  const [prepared, setPrepared] = useState(true)
  const [support, setSupport] = useState<{ mime: string; answer: boolean }>()
  const result = audioSwitch(target, BigInt(offset), prepared)
  const mime = `audio/mp4; codecs="${result.next.codec}"`
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>Representation change<select value={target} onChange={event => { setTarget(event.target.value as keyof typeof switchTargets); setSupport(undefined) }}>
        {Object.entries(descriptions).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>New intended PTS offset (ms)<input type="number" min="-1000" max="1000" value={offset} onChange={event => setOffset(Math.min(1000, Math.max(-1000, Math.trunc(event.target.valueAsNumber || 0))))} /></label>
      <label>Discard preroll or priming<input type="checkbox" checked={prepared} onChange={event => setPrepared(event.target.checked)} /></label>
    </div>
    <p>Current · {result.initial.codec} · {result.initial.bitrate} kb/s · {result.initial.rate} Hz · {result.initial.layout}.<br />
      Target · {result.next.codec} · {result.next.bitrate} kb/s · {result.next.rate} Hz · {result.next.layout} · {result.next.setup}.</p>
    <p>{result.changesConfig ? 'The decoder configuration changes. ' : 'The modeled decoder configuration stays the same. '}{result.next.preparation}</p>
    <output aria-live="polite">{result.continuity} · first audible output {milliseconds(result.presentedOffset)} ms relative to the switch · discarded {milliseconds(result.discarded)} ms.</output>
    <p>Containers and decoders can require setup before the intended switch. The model assumes preceding coded units are available and isolates their audible contribution.</p>
    <button type="button" disabled={typeof MediaSource === 'undefined'} onClick={() => setSupport({ mime, answer: MediaSource.isTypeSupported(mime) })}>Check this browser’s native MSE type support</button>
    {typeof MediaSource === 'undefined' && <p>Native MediaSource is unavailable in this browser.</p>}
    {support && <output aria-live="polite"><code>{support.mime}</code> · {String(support.answer)}. This is the MIME and codec query. A real switch also depends on the initialization segment and the player’s append, reconfiguration, and track handling.</output>}
  </div>
}
