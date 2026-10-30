import { countEstablishments, type EstablishmentCount } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Os totais do resumo do mês (Início). */
export interface DashboardTotals {
  establishmentCount: EstablishmentCount
  issuedCount: number
  /** Só os consumos financeiros (PP-94); os quantitativos vão à parte. */
  consumedCount: number
  expiredCount: number
  /** "+ Q quantitativos" ao lado dos consumidos (PP-95). */
  quantitativeConsumedCount: number
  quantitativeIssuedCount: number
  /**
   * % de consumidos financeiros sobre os emitidos financeiros (emitidos menos
   * os quantitativos) — a mesma conta da API por parceiro
   * (`DashboardService.summarizeOne`); `null` sem nenhum emitido financeiro.
   */
  usageRate: number | null
  /** Repasse do período: a soma de `totalDueCents` de todos os extratos. */
  totalDueCents: number
}

/**
 * Soma o resumo por estabelecimento num total só. A API anterior ao PP-94
 * não manda os campos de quantitativos: ausência conta como zero.
 */
export function summarizeDashboard(
  establishments: EstablishmentDashboardSummary[],
): DashboardTotals {
  let issuedCount = 0
  let consumedCount = 0
  let expiredCount = 0
  let quantitativeConsumedCount = 0
  let quantitativeIssuedCount = 0
  let totalDueCents = 0
  for (const item of establishments) {
    issuedCount += item.issuedCount
    consumedCount += item.consumedCount
    expiredCount += item.expiredCount
    quantitativeConsumedCount += item.quantitativeConsumedCount ?? 0
    quantitativeIssuedCount += item.quantitativeIssuedCount ?? 0
    for (const statement of item.statements) totalDueCents += statement.totalDueCents ?? 0
  }
  const financialIssued = issuedCount - quantitativeIssuedCount
  return {
    establishmentCount: countEstablishments(establishments),
    issuedCount,
    consumedCount,
    expiredCount,
    quantitativeConsumedCount,
    quantitativeIssuedCount,
    usageRate: financialIssued > 0 ? (consumedCount / financialIssued) * 100 : null,
    totalDueCents,
  }
}
