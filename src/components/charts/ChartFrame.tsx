import type { ReactNode } from 'react'
import { chartColor } from './chart-colors'
import { CHART_HEIGHT, CHART_WIDTH, EMPTY_CHART_TEXT, type ChartSeries } from './chart-types'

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
  children,
}: {
  summary: string
  series?: ChartSeries[]
  height?: number
  children: ReactNode
}) {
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
      <svg
        role="img"
        aria-label={summary}
        viewBox={`0 0 ${CHART_WIDTH} ${height}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        className="overflow-visible"
      >
        {children}
      </svg>
    </figure>
  )
}
