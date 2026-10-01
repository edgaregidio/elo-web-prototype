import { countEstablishments, type EstablishmentCount } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Os totais do resumo do mês — os mesmos no Dashboard e no Início. */
export interface DashboardTotals {
  establishmentCount: EstablishmentCount
  issuedCount: number
  consumedCount: number
  expiredCount: number
  /** % de consumidos sobre emitidos; `null` sem nenhum emitido. */
  usageRate: number | null
  /** Repasse do período: a soma de `totalDueCents` de todos os extratos. */
  totalDueCents: number
}

/**
 * Soma o resumo por estabelecimento num total só. Uma regra para as duas
 * telas que mostram "os mesmos totais" (Dashboard e o resumo do Início), para
 * elas não divergirem quando a contagem mudar.
 */
export function summarizeDashboard(
  establishments: EstablishmentDashboardSummary[],
): DashboardTotals {
  let issuedCount = 0
  let consumedCount = 0
  let expiredCount = 0
  let totalDueCents = 0
  for (const item of establishments) {
    issuedCount += item.issuedCount
    consumedCount += item.consumedCount
    expiredCount += item.expiredCount
    for (const statement of item.statements) totalDueCents += statement.totalDueCents ?? 0
  }
  return {
    establishmentCount: countEstablishments(establishments),
    issuedCount,
    consumedCount,
    expiredCount,
    usageRate: issuedCount > 0 ? (consumedCount / issuedCount) * 100 : null,
    totalDueCents,
  }
}
