import type { DashboardSeriesPoint } from '../../../features/reports/types/reports.types'

export type SeriesRow = DashboardSeriesPoint & { label: string }

/**
 * A série não tem `totals` na API: o Total desta aba é a soma dos pontos,
 * feita aqui (AC6) — e o valor consumido só entra se algum mês o trouxe
 * (vem `null` com recorte de empresa/sala).
 */
export function summarizeSeriesRows(points: DashboardSeriesPoint[]): SeriesRow {
  const sum = (pick: (p: DashboardSeriesPoint) => number | null) =>
    points.reduce((acc, p) => acc + (pick(p) ?? 0), 0)
  const hasValue = points.some((p) => p.consumedValueCents !== null)
  return {
    label: 'Total',
    period: 'total',
    issued: sum((p) => p.issued),
    consumed: sum((p) => p.consumed),
    expired: sum((p) => p.expired),
    cancelled: sum((p) => p.cancelled),
    quantitativeCount: sum((p) => p.quantitativeCount),
    consumedValueCents: hasValue ? sum((p) => p.consumedValueCents) : null,
  }
}
