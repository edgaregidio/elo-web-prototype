import type { DashboardSeriesPoint } from '../../../features/reports/types/reports.types'

export type SeriesRow = DashboardSeriesPoint & { label: string }

/**
 * A série não tem `totals` na API: o Total desta aba é a soma dos pontos,
 * feita aqui (AC6) — e o valor consumido só entra se algum mês o trouxe
 * como número: vem `null` na leitura ao vivo (recorte de empresa/sala, ou a
 * central limitada por vínculo) e AUSENTE para quem não tem acesso ao
 * extrato detalhado (PP-773). `undefined` não é valor (PP-829).
 */
export function summarizeSeriesRows(points: DashboardSeriesPoint[]): SeriesRow {
  const sum = (pick: (p: DashboardSeriesPoint) => number | null | undefined) =>
    points.reduce((acc, p) => acc + (pick(p) ?? 0), 0)
  const hasValue = seriesHasValue(points)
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

/**
 * Se a série traz o valor consumido: TODO mês com número. A API manda o campo
 * igual em todos os pontos de uma resposta; um mês sem ele faria do Total uma
 * soma parcial apresentada como completa — então nada de valor (PP-829).
 */
export function seriesHasValue(points: DashboardSeriesPoint[]): boolean {
  return points.length > 0 && points.every((p) => typeof p.consumedValueCents === 'number')
}
