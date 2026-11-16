import { useMemo, useState, type ReactNode } from 'react'
import { chartColor } from './chart-colors'
import { ChartTooltip } from './ChartTooltip'
import { makeBindTooltip, type BindTooltip, type TooltipTarget } from './chart-tooltip'
import { CHART_HEIGHT, EMPTY_CHART_TEXT, type ChartSeries } from './chart-types'

export function ChartEmpty() {
  return <p className="py-8 text-center text-sm font-bold text-text-muted">{EMPTY_CHART_TEXT}</p>
}

/**
 * Moldura comum: `role="img"` com o resumo gerado (AC3) e a legenda (duas
 * séries ou mais — a cor nunca é a única pista da identidade).
 */
export function ChartFrame({
  summary,
  series,
  height = CHART_HEIGHT,
  width,
  containerRef,
  children,
}: {
  summary: string
  series?: ChartSeries[]
  height?: number
  /** Largura medida por `useChartWidth` — vira a largura do `viewBox`. */
  width: number
  containerRef: (element: HTMLElement | null) => void
  children: ReactNode | ((bind: BindTooltip) => ReactNode)
}) {
  const [tip, setTip] = useState<TooltipTarget | null>(null)
  const bind = useMemo(() => makeBindTooltip(setTip, () => setTip(null)), [])
  return (
    <figure className="flex flex-col gap-2">
      {series && series.length > 1 && (
        <ul aria-hidden="true" className="flex flex-wrap gap-4 text-xs font-bold text-text-muted">
          {series.map((s, index) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ background: chartColor(index) }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      <div ref={containerRef} className="relative">
        <svg
          role="img"
          aria-label={summary}
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          preserveAspectRatio="xMidYMin meet"
          className="overflow-visible"
          onPointerDown={() => setTip(null)}
        >
          {typeof children === 'function' ? children(bind) : children}
        </svg>
        {tip && <ChartTooltip target={tip} width={width} height={height} />}
      </div>
    </figure>
  )
}
