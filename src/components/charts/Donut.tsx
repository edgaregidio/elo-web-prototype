import { Group } from '@visx/group'
import { Pie } from '@visx/shape'
import { chartColor } from './chart-colors'
import { summarizeBars } from './chart-summary'
import { defaultFormat, type ChartBar, type ValueFormatter } from './chart-types'
import { ChartEmpty, ChartFrame } from './ChartFrame'
import { useChartWidth } from './chart-width'

const DONUT_HEIGHT = 200

/** Partes de um todo (até três fatias), com 2px de vão entre elas. */
export function Donut({
  title,
  slices,
  format = defaultFormat,
}: {
  title: string
  slices: ChartBar[]
  format?: ValueFormatter
}) {
  const { ref, width } = useChartWidth()
  const visible = slices.filter((s) => s.value > 0)
  if (visible.length === 0) return <ChartEmpty />
  const radius = DONUT_HEIGHT / 2 - 8
  return (
    <ChartFrame
      summary={summarizeBars(title, slices, format)}
      series={slices.map((s) => ({ key: s.label, label: s.label }))}
      height={DONUT_HEIGHT}
      width={width}
      containerRef={ref}
    >
      {(bind) => (
        <Group left={width / 2} top={DONUT_HEIGHT / 2}>
          <Pie
            data={visible}
            pieValue={(s) => s.value}
            outerRadius={radius}
            innerRadius={radius * 0.6}
            padAngle={0.02}
          >
            {(pie) =>
              pie.arcs.map((arc) => {
                const [cx, cy] = pie.path.centroid(arc)
                const color = chartColor(slices.indexOf(arc.data))
                return (
                  <path
                    key={arc.data.label}
                    data-slice
                    d={pie.path(arc) ?? ''}
                    className="transition-opacity hover:opacity-80"
                    style={{ fill: color }}
                    {...bind({
                      x: width / 2 + cx,
                      y: DONUT_HEIGHT / 2 + cy,
                      title: arc.data.label,
                      rows: [{ label: title, value: format(arc.data.value), color }],
                    })}
                  />
                )
              })
            }
          </Pie>
        </Group>
      )}
    </ChartFrame>
  )
}
