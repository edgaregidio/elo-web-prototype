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
  /** As emissões quantitativas, limitadas por estabelecimento ao `issuedCount`. */
  quantitativeIssuedCount: number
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
  let quantitativeIssuedCount = 0
  let consumedCount = 0
  let expiredCount = 0
  let totalDueCents = 0
  for (const item of establishments) {
    issuedCount += item.issuedCount
    const quantitative = quantitativeIssuedOf(item)
    quantitativeIssuedCount += quantitative
    financialIssuedCount += item.issuedCount - quantitative
    consumedCount += item.consumedCount
    expiredCount += item.expiredCount
    for (const statement of item.statements) totalDueCents += statement.totalDueCents ?? 0
  }
  return {
    establishmentCount: countEstablishments(establishments),
    issuedCount,
    financialIssuedCount,
    quantitativeIssuedCount,
    consumedCount,
    expiredCount,
    usageRate: financialIssuedCount > 0 ? (consumedCount / financialIssuedCount) * 100 : null,
    totalDueCents,
  }
}

/**
 * As emissões quantitativas de um estabelecimento, limitadas ao seu
 * `issuedCount`. Os dois contadores não são reconciliados no fechamento: um Q
 * maior que o total viraria número financeiro negativo, que (somado) comeria
 * as emissões reais dos outros estabelecimentos. Limitado aqui, financeiro +
 * quantitativo = `issuedCount` sempre, e com dado coerente a base é a da API.
 * Não é garantia contra taxa acima de 100%: um estabelecimento incoerente que
 * tenha consumos ainda os soma ao numerador (review da PR #140).
 */
export function quantitativeIssuedOf(item: EstablishmentDashboardSummary): number {
  return Math.min(Math.max(0, item.quantitativeIssuedCount ?? 0), item.issuedCount)
}
