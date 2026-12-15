import { AxisBottom, AxisLeft } from '@visx/axis'
import { Group } from '@visx/group'
import { scaleLinear, scalePoint } from '@visx/scale'
import { LinePath } from '@visx/shape'
import { axisBottomProps, axisLeftProps, valueAxisWidth, visibleTicks } from './axis-style'
import { useChartWidth } from './chart-width'
import { chartColor } from './chart-colors'
import { summarizeSeries } from './chart-summary'
import {
  defaultFormat,
  type ChartPoint,
  type ChartSeries,
  type ValueFormatter,
} from './chart-types'
import { ChartEmpty, ChartFrame } from './ChartFrame'
import { CHART_HEIGHT, CHART_MARGIN } from './chart-types'

export interface LineSeriesProps {
  title: string
  points: ChartPoint[]
  series: ChartSeries[]
  height?: number
  format?: ValueFormatter
  /** Sem eixos (mini-gráfico do Início). */
  compact?: boolean
}

/** Linhas por mês: uma por série, marcador em cada ponto com o valor no `<title>`. */
export function LineSeries({
  title,
  points,
  series,
  height = CHART_HEIGHT,
  format = defaultFormat,
  compact = false,
}: LineSeriesProps) {
  const { ref, width } = useChartWidth()
  if (points.length === 0) return <ChartEmpty />
  const max = Math.max(1, ...points.flatMap((p) => series.map((s) => p.values[s.key] ?? 0)))
  const margin = compact
    ? { top: 8, right: 8, bottom: 8, left: 8 }
    : { ...CHART_MARGIN, left: valueAxisWidth(format(max)) }
  const innerWidth = width - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
  const x = scalePoint<string>({
    domain: points.map((p) => p.label),
    range: [0, innerWidth],
    padding: 0.5,
  })
  const y = scaleLinear<number>({ domain: [0, max], range: [innerHeight, 0], nice: true })

  return (
    <ChartFrame
      summary={summarizeSeries(title, points, series, format)}
      series={series}
      height={height}
      width={width}
      containerRef={ref}
    >
      {(bind) => (
        <Group left={margin.left} top={margin.top}>
          {series.map((s, index) => (
            <g key={s.key}>
              <LinePath
                data={points}
                x={(p) => x(p.label) ?? 0}
                y={(p) => y(p.values[s.key] ?? 0)}
                stroke={chartColor(index)}
                strokeWidth={2}
                fill="none"
              />
              {points.map((p) => (
                <circle
                  key={p.label}
                  data-point
                  cx={x(p.label) ?? 0}
                  cy={y(p.values[s.key] ?? 0)}
                  r={compact ? 3 : 4}
                  className="cursor-pointer"
                  style={{ fill: chartColor(index), stroke: 'var(--color-card)', strokeWidth: 2 }}
                  {...bind({
                    x: margin.left + (x(p.label) ?? 0),
                    y: margin.top + y(p.values[s.key] ?? 0),
                    title: p.label,
                    rows: series.map((other, otherIndex) => ({
                      label: other.label,
                      value: format(p.values[other.key] ?? 0),
                      color: chartColor(otherIndex),
                    })),
                  })}
                />
              ))}
            </g>
          ))}
          {!compact && (
            <>
              <AxisLeft
                scale={y}
                numTicks={4}
                tickFormat={(v) => format(Number(v))}
                {...axisLeftProps}
              />
              <AxisBottom
                scale={x}
                top={innerHeight}
                tickValues={visibleTicks(
                  points.map((p) => p.label),
                  innerWidth,
                )}
                {...axisBottomProps}
              />
            </>
          )}
        </Group>
      )}
    </ChartFrame>
  )
}
