import { AxisBottom, AxisLeft } from '@visx/axis'
import { Group } from '@visx/group'
import { scaleBand, scaleLinear } from '@visx/scale'
import { Bar } from '@visx/shape'
import {
  axisBottomProps,
  axisLeftProps,
  fitLabel,
  numericTicks,
  tickStep,
  valueAxisWidth,
  visibleTicks,
} from './axis-style'
import { useChartWidth } from './chart-width'
import { chartColor } from './chart-colors'
import { summarizeBars } from './chart-summary'
import { defaultFormat, type ChartBar, type ValueFormatter } from './chart-types'
import { ChartEmpty, ChartFrame } from './ChartFrame'
import { CHART_HEIGHT, CHART_MARGIN } from './chart-types'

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
  const { ref, width } = useChartWidth()
  if (bars.length === 0) return <ChartEmpty />
  const horizontal = orientation === 'horizontal'
  const max = Math.max(1, ...bars.map((b) => b.value))
  const margin = horizontal
    ? { ...CHART_MARGIN, left: Math.min(160, Math.round(width * 0.4)), right: 32 }
    : { ...CHART_MARGIN, left: valueAxisWidth(format(max)) }
  const height = horizontal ? margin.top + margin.bottom + bars.length * BAR_ROW : CHART_HEIGHT
  const innerWidth = width - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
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
  const step = tickStep(bars.length, innerWidth)
  const labelRoom = horizontal ? margin.left - 12 : (innerWidth / bars.length) * step - 4
  const labelOf = (key: string) => fitLabel(bars[Number(key)]?.label ?? '', labelRoom)
  const bottomKeys = visibleTicks(
    bars.map((_, i) => `${i}`),
    innerWidth,
  )

  return (
    <ChartFrame
      summary={summarizeBars(title, bars, format)}
      height={height}
      width={width}
      containerRef={ref}
    >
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
              <AxisLeft scale={band} tickFormat={labelOf} hideTicks {...axisLeftProps} />
              <AxisBottom
                scale={value}
                top={innerHeight}
                numTicks={numericTicks(innerWidth)}
                tickFormat={(v) => format(Number(v))}
                {...axisBottomProps}
              />
            </>
          ) : (
            <>
              <AxisLeft
                scale={value}
                numTicks={4}
                tickFormat={(v) => format(Number(v))}
                {...axisLeftProps}
              />
              <AxisBottom
                scale={band}
                top={innerHeight}
                tickValues={bottomKeys}
                tickFormat={labelOf}
                {...axisBottomProps}
              />
            </>
          )}
        </Group>
      )}
    </ChartFrame>
  )
}
