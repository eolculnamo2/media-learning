import { useState } from 'react'
import { formatDecimal, formatFraction, roundingPolicies } from '../../data/exactRational'
import type { RoundingPolicy } from '../../data/exactRational'
import { audioTimingBases, compareTimestampAccumulation, convertAudioTime, videoClockRates } from './audioTimingModel'
import type { TimingUnit, TimingUnits, VideoClockRate } from './audioTimingModel'
import { DspPlot } from './DspPlot'

const defaultUnits: TimingUnits = { sampleRate: 48000n, audioTimescale: 44100n, videoRate: '30000/1001' }

function roundingControl(selected: RoundingPolicy, update: (value: RoundingPolicy) => void) {
  return <label>Rounding policy<select value={selected} onChange={event => update(event.target.value as RoundingPolicy)}>
    {Object.entries(roundingPolicies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select></label>
}

export function AudioTimeCalculator() {
  const [ticks, setTicks] = useState('-1024')
  const [source, setSource] = useState<TimingUnit>('PCM frame')
  const [rate, setRate] = useState('48000')
  const [scale, setScale] = useState('44100')
  const [videoRate, setVideoRate] = useState<VideoClockRate>(defaultUnits.videoRate)
  const [policy, setPolicy] = useState<RoundingPolicy>('nearest-even')
  let rows: ReturnType<typeof convertAudioTime> | undefined
  let error: string | undefined
  try {
    if (!/^[+-]?\d{1,20}$/.test(ticks) || !/^\d{1,10}$/.test(rate) || !/^\d{1,10}$/.test(scale)) {
      throw new RangeError('Use a signed integer position and positive integer clock rates')
    }
    rows = convertAudioTime(BigInt(ticks), source, { sampleRate: BigInt(rate), audioTimescale: BigInt(scale), videoRate }, policy)
  } catch (failure) {
    error = failure instanceof Error ? failure.message : 'Invalid input'
  }
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>Input position<input type="text" maxLength={21} value={ticks} onChange={event => setTicks(event.target.value)} /></label>
      <label>Input unit<select value={source} onChange={event => setSource(event.target.value as TimingUnit)}>
        {Object.keys(audioTimingBases(defaultUnits)).map(unit => <option key={unit}>{unit}</option>)}
      </select></label>
      <label>PCM sample rate (Hz)<input type="text" inputMode="numeric" maxLength={10} value={rate} onChange={event => setRate(event.target.value)} /></label>
      <label>Audio media timescale (ticks/s)<input type="text" inputMode="numeric" maxLength={10} value={scale} onChange={event => setScale(event.target.value)} /></label>
      <label>Video rate (fps)<select value={videoRate} onChange={event => setVideoRate(event.target.value as VideoClockRate)}>
        {Object.keys(videoClockRates).map(value => <option key={value}>{value}</option>)}
      </select></label>
      {roundingControl(policy, setPolicy)}
    </div>
    {error && <output className="audio-timeline-fault">{error}</output>}
    {rows && <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Exact conversions">
      <table className="audio-timeline-table">
        <thead><tr><th>Destination</th><th>Exact</th><th>Decimal</th><th>Rounded</th><th>Error (destination units)</th><th>Error (s)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.unit}>
          <th scope="row">{row.unit}</th><td>{formatFraction(row.exactTicks)}</td><td>{formatDecimal(row.exactTicks, 9)}</td>
          <td>{row.ticks.toString()}</td><td>{formatFraction(row.errorTicks)}</td><td>{formatFraction(row.errorSeconds)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>
}

const horizons = { '10': '10 seconds', '60': '1 minute', '3600': '1 hour', '86400': '1 day', '604800': '7 days' }

export function TimestampAccumulationLab() {
  const [rate, setRate] = useState('48000')
  const [size, setSize] = useState('1024')
  const [target, setTarget] = useState('1000000')
  const [horizon, setHorizon] = useState('3600')
  const [policy, setPolicy] = useState<RoundingPolicy>('nearest-even')
  const count = BigInt(horizon) * BigInt(rate) / BigInt(size)
  const sampleCount = count * BigInt(size)
  const result = compareTimestampAccumulation(count, BigInt(size), BigInt(rate), BigInt(target), policy)
  const traces = Array.from({ length: 81 }, (_, index) => {
    const position = count * BigInt(index) / 80n
    const value = compareTimestampAccumulation(position, BigInt(size), BigInt(rate), BigInt(target), policy)
    return { hours: Number(position * BigInt(size)) / Number(rate) / 3600, value }
  })
  const perFrameError = Number(result.perFrameError.numerator) / Number(result.perFrameError.denominator)
  const targetLabel = target === '1000000' ? 'µs' : target === '1000' ? 'ms' : '90 kHz ticks'
  function errorPoints(field: 'perFrameError' | 'cumulativeError' | 'carryError') {
    return traces.map(({ hours, value }) => ({ x: hours, y: Number(value[field].numerator) / Number(value[field].denominator) }))
  }
  return <div className="audio-timeline-lab">
    <div className="audio-timeline-controls">
      <label>Sample rate (Hz)<select value={rate} onChange={event => setRate(event.target.value)}>
        <option>44100</option><option>48000</option><option>96000</option>
      </select></label>
      <label>PCM frames per increment<select value={size} onChange={event => setSize(event.target.value)}>
        <option>960</option><option>1024</option><option>1152</option><option>2048</option>
      </select></label>
      <label>Destination clock<select value={target} onChange={event => setTarget(event.target.value)}>
        <option value="1000000">Microseconds</option><option value="1000">Milliseconds</option><option value="90000">90 kHz</option>
      </select></label>
      <label>Horizon<select value={horizon} onChange={event => setHorizon(event.target.value)}>
        {Object.entries(horizons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {roundingControl(policy, setPolicy)}
    </div>
    <p>Last whole increment by the horizon · {count.toString()} units · {sampleCount.toString()} PCM frames · exact step {formatFraction(result.step)} {targetLabel}.</p>
    <div className="audio-timeline-scroll" tabIndex={0} role="region" aria-label="Timestamp accumulation results">
      <table className="audio-timeline-table">
        <thead><tr><th>Method</th><th>Destination position ({targetLabel})</th><th>Exact error ({targetLabel})</th></tr></thead>
        <tbody>
          <tr><th scope="row">Round each step</th><td>{result.perFrame.toString()}</td><td>{formatFraction(result.perFrameError)}</td></tr>
          <tr><th scope="row">Rescale cumulative samples</th><td>{result.cumulative.toString()}</td><td>{formatFraction(result.cumulativeError)}</td></tr>
          <tr><th scope="row">Keep rational timestamp</th><td>{formatFraction(result.exact)}</td><td>0</td></tr>
          <tr><th scope="row">Carry remainder, then round</th><td>{result.carry.toString()}</td><td>{formatFraction(result.carryError)}</td></tr>
        </tbody>
      </table>
    </div>
    <p>Carry before final rounding · {result.quotient.toString()} whole ticks + {formatFraction(result.remainder)} tick residual.</p>
    <DspPlot title="Error from rounding every step" xLabel="Elapsed hours" yLabel={targetLabel}
      xDomain={[0, Number(horizon) / 3600]} yDomain={[Math.min(-1, perFrameError), Math.max(1, perFrameError)]}
      series={[{ kind: 'input', label: 'Round each step', points: errorPoints('perFrameError') }]} />
    <DspPlot title="Error across cumulative and carry methods" xLabel="Elapsed hours" yLabel={targetLabel}
      xDomain={[0, Number(horizon) / 3600]} yDomain={[-1, 1]}
      series={[
        { kind: 'output', label: 'Cumulative and carry coincide', points: errorPoints('cumulativeError') },
        { kind: 'target', label: 'Exact rational', points: [{ x: 0, y: 0 }, { x: Number(horizon) / 3600, y: 0 }] },
      ]} />
  </div>
}
