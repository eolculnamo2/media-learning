import { line, scaleLinear } from 'd3'
import { segmentAlignment } from './audioMathModel'
import type { readSegmentInputs } from './audioFormulas'
import { formatFraction, multiplyRational, rational } from '../../data/exactRational'
import type { Rational } from '../../data/exactRational'

type SegmentInputs = ReturnType<typeof readSegmentInputs>

const errorMs = (seconds: Rational) => multiplyRational(seconds, rational(1000n))
const asPlotNumber = ({ numerator, denominator }: Rational) => Number(numerator) / Number(denominator)

function tickLabel(tick: number) {
  const magnitude = Math.abs(tick)
  if (magnitude > 0 && (magnitude < 0.001 || magnitude >= 1000000)) return tick.toExponential(2)
  return tick.toLocaleString('en-US', { maximumSignificantDigits: 4 })
}

export function SegmentErrorPlot({ duration, boundary, perUnit, rate, rounding }: SegmentInputs) {
  // Start a new window at the selected boundary to keep work independent of the stream length.
  const points = Array.from({ length: 8 }, (_, index) => {
    const id = boundary + BigInt(index)
    const result = segmentAlignment(duration, id, perUnit, rate, rounding)
    return { id, fixed: errorMs(result.fixedErrorSeconds), timeline: errorMs(result.timelineErrorSeconds) }
  })

  const x = scaleLinear().domain([0, points.length - 1]).range([68, 491])
  const extent = Math.max(...points.flatMap(({ fixed, timeline }) => [Math.abs(asPlotNumber(fixed)), Math.abs(asPlotNumber(timeline))])) || 1
  const y = scaleLinear().domain([-extent, extent]).nice(4).range([146, 14])
  const trace = (series: 'fixed' | 'timeline') => line<(typeof points)[number]>()
    .x((_, index) => x(index)).y((point) => y(asPlotNumber(point[series])))(points)

  return (
    <figure className="audio-math-plot">
      <figcaption>Boundary error relative to the target (ms)</figcaption>
      <p className="audio-math-legend"><span data-series="fixed">Fixed unit count</span><span data-series="timeline">Timeline rounding</span></p>
      <svg viewBox="0 0 510 176" role="img" aria-label="Fixed count and timeline rounding errors across eight segment boundaries. Exact values follow.">
        {y.ticks(4).map((tick) => (
          <g key={tick} className="audio-math-gridline">
            <line x1={x(0)} x2={x(7)} y1={y(tick)} y2={y(tick)} />
            <text x={x(0) - 7} y={y(tick)} dy="0.33em" textAnchor="end">{tickLabel(tick)}</text>
          </g>
        ))}
        <text x={x(0)} y="168">Selected boundary</text>
        <text x={x(7)} y="168" textAnchor="end">+7 segments</text>
        <path data-series="fixed" d={trace('fixed') ?? undefined} />
        <path data-series="timeline" d={trace('timeline') ?? undefined} />
        {points.map((point, index) => (
          <g key={point.id.toString()}>
            <circle data-series="fixed" cx={x(index)} cy={y(asPlotNumber(point.fixed))} r="3" />
            <circle data-series="timeline" cx={x(index)} cy={y(asPlotNumber(point.timeline))} r="3" />
          </g>
        ))}
      </svg>
      <details>
        <summary>Exact boundary errors</summary>
        <table>
          <thead><tr><th scope="col">Boundary</th><th scope="col">Fixed count (ms)</th><th scope="col">Timeline (ms)</th></tr></thead>
          <tbody>{points.map(({ id, fixed, timeline }) => (
            <tr key={id.toString()}><th scope="row">{id.toLocaleString('en-US')}</th><td>{formatFraction(fixed)}</td><td>{formatFraction(timeline)}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </figure>
  )
}
