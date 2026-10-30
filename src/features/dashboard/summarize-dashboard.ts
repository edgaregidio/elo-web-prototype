import { countEstablishments, type EstablishmentCount } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Os totais do resumo do mês — os mesmos no Dashboard e no Início. */
export interface DashboardTotals {
  establishmentCount: EstablishmentCount
  issuedCount: number
  /**
   * Só as emissões com valor (`issuedCount` menos as quantitativas): o número
   * do card "Vouchers Emitidos" (decisão do dono, 30/10) e a base da taxa.
   */
  financialIssuedCount: number
  consumedCount: number
  expiredCount: number
  /**
   * % de consumidos sobre emitidos FINANCEIROS (`issuedCount` menos as
   * emissões quantitativas), a mesma base do `usageRate` da API (PP-94):
   * `consumedCount` já é só financeiro. `null` sem nenhuma emissão financeira.
   */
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
  let financialIssuedCount = 0
  let consumedCount = 0
  let expiredCount = 0
  let totalDueCents = 0
  for (const item of establishments) {
    issuedCount += item.issuedCount
    financialIssuedCount += item.issuedCount - (item.quantitativeIssuedCount ?? 0)
    consumedCount += item.consumedCount
    expiredCount += item.expiredCount
    for (const statement of item.statements) totalDueCents += statement.totalDueCents ?? 0
  }
  return {
    establishmentCount: countEstablishments(establishments),
    issuedCount,
    // Piso em zero só no TOTAL: os contadores não são reconciliados no
    // fechamento, e um Q maior que o total não pode virar número negativo no
    // card. Por estabelecimento, o piso fazia card + nota passarem do
    // issuedCount e tirava a taxa da base da API (review da PR #140).
    financialIssuedCount: Math.max(0, financialIssuedCount),
    consumedCount,
    expiredCount,
    usageRate: financialIssuedCount > 0 ? (consumedCount / financialIssuedCount) * 100 : null,
    totalDueCents,
  }
}
