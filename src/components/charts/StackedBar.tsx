import { AxisBottom, AxisLeft } from '@visx/axis'
import { Group } from '@visx/group'
import { scaleBand, scaleLinear } from '@visx/scale'
import { Bar } from '@visx/shape'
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

export interface StackedBarProps {
  title: string
  stacks: ChartPoint[]
  series: ChartSeries[]
  format?: ValueFormatter
}

/** Barras verticais empilhadas; 2px de vão entre segmentos (o fundo do card). */
export function StackedBar({ title, stacks, series, format = defaultFormat }: StackedBarProps) {
  const { ref, width } = useChartWidth()
  if (stacks.length === 0) return <ChartEmpty />
  const total = (p: ChartPoint) => series.reduce((sum, s) => sum + (p.values[s.key] ?? 0), 0)
  const max = Math.max(1, ...stacks.map(total))
  const margin = { ...CHART_MARGIN, left: valueAxisWidth(format(max)) }
  const innerWidth = width - margin.left - margin.right
  const innerHeight = CHART_HEIGHT - margin.top - margin.bottom
  const x = scaleBand<string>({
    domain: stacks.map((p) => p.label),
    range: [0, innerWidth],
    padding: 0.4,
  })
  const y = scaleLinear<number>({ domain: [0, max], range: [innerHeight, 0], nice: true })

  return (
    <ChartFrame
      summary={summarizeSeries(title, stacks, series, format)}
      series={series}
      width={width}
      containerRef={ref}
    >
      {(bind) => (
        <Group left={margin.left} top={margin.top}>
          {stacks.map((stack) => {
            let base = 0
            return (
              <g key={stack.label}>
                {series.map((s, index) => {
                  const v = stack.values[s.key] ?? 0
                  if (v <= 0) return null
                  const top = y(base + v)
                  const height = y(base) - top
                  base += v
                  return (
                    <Bar
                      key={s.key}
                      data-segment
                      x={x(stack.label) ?? 0}
                      y={top}
                      width={x.bandwidth()}
                      height={Math.max(0, height - 2)}
                      rx={2}
                      className="transition-opacity hover:opacity-80"
                      style={{ fill: chartColor(index) }}
                      {...bind({
                        x: margin.left + (x(stack.label) ?? 0) + x.bandwidth() / 2,
                        y: margin.top + top,
                        title: stack.label,
                        rows: [
                          ...series.map((other, otherIndex) => ({
                            label: other.label,
                            value: format(stack.values[other.key] ?? 0),
                            color: chartColor(otherIndex),
                          })),
                          { label: 'Total', value: format(total(stack)) },
                        ],
                      })}
                    />
                  )
                })}
              </g>
            )
          })}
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
              stacks.map((p) => p.label),
              innerWidth,
            )}
            {...axisBottomProps}
          />
        </Group>
      )}
    </ChartFrame>
  )
}
