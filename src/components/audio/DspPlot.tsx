import { format, line, scaleLinear } from 'd3'

export interface DspPoint {
  x: number
  y: number | null
}

interface DspSeries {
  label: string
  kind: 'input' | 'output' | 'target' | 'secondary'
  points: readonly DspPoint[]
}

interface DspPlotProps {
  title: string
  xLabel: string
  yLabel: string
  xDomain: [number, number]
  yDomain: [number, number]
  series: readonly DspSeries[]
  markerX?: number
  stemsFrom?: number
}

export function DspPlot({ title, xLabel, yLabel, xDomain, yDomain, series, markerX, stemsFrom }: DspPlotProps) {
  const left = 46
  const right = 412
  const top = 12
  const bottom = 143
  const x = scaleLinear(xDomain, [left, right])
  const y = scaleLinear(yDomain, [bottom, top])
  const tickLabel = format('~g')
  const path = line<DspPoint>()
    .defined(({ y: value }) => value !== null && Number.isFinite(value))
    .x(({ x: position }) => x(position))
    .y(({ y: value }) => y(value ?? 0))
  return (
    <figure className="audio-dsp-figure">
      <figcaption>{title} <span>· {yLabel}</span></figcaption>
      <svg viewBox="0 0 424 184" className="audio-dsp-plot" role="img" aria-label={`${title}. ${xLabel} and ${yLabel}.`}>
        {y.ticks(4).map((tick) => (
          <g key={tick}>
            <line className="audio-dsp-gridline" x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
            <text x={left - 6} y={y(tick)} dy=".32em" textAnchor="end">{tickLabel(tick)}</text>
          </g>
        ))}
        <path className="audio-dsp-gridline" fill="none" d={`M${left} ${top}V${bottom}H${right}`} />
        {x.ticks(5).map((tick) => (
          <text key={tick} x={x(tick)} y={bottom + 15} textAnchor="middle">{tickLabel(tick)}</text>
        ))}
        <text x={(left + right) / 2} y={bottom + 33} textAnchor="middle">{xLabel}</text>
        {markerX !== undefined && <line className="audio-dsp-marker" x1={x(markerX)} x2={x(markerX)} y1={top} y2={bottom} />}
        {series.map(({ label, kind, points }) => (
          <g key={label} className="audio-dsp-trace" data-trace={kind}>
            {stemsFrom === undefined
              ? <path d={path(points) ?? undefined} />
              : points.map((point) => point.y === null ? null : (
                <line key={point.x} x1={x(point.x)} x2={x(point.x)} y1={y(stemsFrom)} y2={y(point.y)} />
              ))}
            {markerX !== undefined && points.filter((point) => point.x === markerX && point.y !== null).map((point) => (
              <circle key={point.x} cx={x(point.x)} cy={y(point.y ?? 0)} r={3} />
            ))}
          </g>
        ))}
      </svg>
      <ul className="audio-dsp-key" aria-label={`${title} legend`}>
        {series.map(({ label, kind }) => <li key={label} data-trace={kind}>{label}</li>)}
      </ul>
    </figure>
  )
}
