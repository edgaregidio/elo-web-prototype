import { AxisBottom, AxisLeft } from '@visx/axis'
import { Group } from '@visx/group'
import { scaleBand, scaleLinear } from '@visx/scale'
import { Bar } from '@visx/shape'
import { axisProps } from './axis-style'
import { chartColor } from './chart-colors'
import { summarizeBars } from './chart-summary'
import { defaultFormat, type ChartBar, type ValueFormatter } from './chart-types'
import { ChartEmpty, ChartFrame } from './ChartFrame'
import { CHART_HEIGHT, CHART_MARGIN, CHART_WIDTH } from './chart-types'

export interface BarSeriesProps {
  title: string
  bars: ChartBar[]
  orientation?: 'vertical' | 'horizontal'
  format?: ValueFormatter
}

const BAR_ROW = 28

/** Barras de uma série só; a horizontal cresce com o número de itens (ranking). */
export function BarSeries({
  title,
  bars,
  orientation = 'vertical',
  format = defaultFormat,
}: BarSeriesProps) {
  if (bars.length === 0) return <ChartEmpty />
  const horizontal = orientation === 'horizontal'
  const margin = horizontal ? { ...CHART_MARGIN, left: 160 } : CHART_MARGIN
  const height = horizontal ? margin.top + margin.bottom + bars.length * BAR_ROW : CHART_HEIGHT
  const innerWidth = CHART_WIDTH - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
  const max = Math.max(1, ...bars.map((b) => b.value))
  const band = scaleBand<string>({
    domain: bars.map((_, i) => `${i}`),
    range: horizontal ? [0, innerHeight] : [0, innerWidth],
    padding: 0.25,
  })
  const value = scaleLinear<number>({
    domain: [0, max],
    range: horizontal ? [0, innerWidth] : [innerHeight, 0],
    nice: true,
  })
  const labelOf = (key: string) => truncate(bars[Number(key)]?.label ?? '')

  return (
    <ChartFrame summary={summarizeBars(title, bars, format)} height={height}>
      {(bind) => (
        <Group left={margin.left} top={margin.top}>
          {bars.map((bar, index) => {
            const pos = band(`${index}`) ?? 0
            const length = horizontal ? value(bar.value) : innerHeight - value(bar.value)
            return (
              <Bar
                key={index}
                data-bar
                x={horizontal ? 0 : pos}
                y={horizontal ? pos : value(bar.value)}
                width={horizontal ? length : band.bandwidth()}
                height={horizontal ? band.bandwidth() : length}
                rx={4}
                className="transition-opacity hover:opacity-80"
                style={{ fill: chartColor(0) }}
                {...bind({
                  x: margin.left + (horizontal ? length : pos + band.bandwidth() / 2),
                  y: margin.top + (horizontal ? pos : value(bar.value)),
                  title: bar.label,
                  rows: [{ label: title, value: format(bar.value), color: chartColor(0) }],
                })}
              />
            )
          })}
          {horizontal ? (
            <>
              <AxisLeft scale={band} tickFormat={labelOf} hideTicks {...axisProps} />
              <AxisBottom
                scale={value}
                top={innerHeight}
                numTicks={4}
                tickFormat={(v) => format(Number(v))}
                {...axisProps}
              />
            </>
          ) : (
            <>
              <AxisLeft
                scale={value}
                numTicks={4}
                tickFormat={(v) => format(Number(v))}
                {...axisProps}
              />
              <AxisBottom scale={band} top={innerHeight} tickFormat={labelOf} {...axisProps} />
            </>
          )}
        </Group>
      )}
    </ChartFrame>
  )
}

function truncate(label: string, max = 22): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}
