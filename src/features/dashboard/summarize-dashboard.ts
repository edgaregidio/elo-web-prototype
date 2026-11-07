import { countEstablishments, type EstablishmentCount } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Os totais do resumo do mês (Início). */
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
  /** Só os consumos financeiros (PP-94); os quantitativos vão à parte. */
  consumedCount: number
  expiredCount: number
  /** "+ Q quantitativos" ao lado dos consumidos (PP-95). */
  quantitativeConsumedCount: number
  /**
   * % de consumidos financeiros sobre os emitidos financeiros (emitidos menos
   * os quantitativos) — a mesma conta da API por parceiro
   * (`DashboardService.summarizeOne`); `null` sem nenhum emitido financeiro.
   */
  usageRate: number | null
  /**
   * Repasse do período: a soma de `totalDueCents` de todos os extratos, ou
   * `null` quando algum extrato não traz o valor — ausente (sem acesso ao
   * extrato detalhado, PP-773) ou `null` (leitura ao vivo). Um total parcial
   * seria um número errado; zero no lugar do ausente, um "R$ 0,00" falso
   * (PP-829). Sem nenhum extrato, 0: não há valor faltando — quem decide se
   * a conta pode ver esse zero é a tela (`hasDashboardValueAccess`).
   */
  totalDueCents: number | null
}

/**
 * Soma o resumo por estabelecimento num total só. A API anterior ao PP-94
 * não manda os campos de quantitativos: ausência conta como zero.
 */
export function summarizeDashboard(
  establishments: EstablishmentDashboardSummary[],
): DashboardTotals {
  let issuedCount = 0
  let financialIssuedCount = 0
  let quantitativeIssuedCount = 0
  let consumedCount = 0
  let expiredCount = 0
  let quantitativeConsumedCount = 0
  let totalDueCents: number | null = 0
  for (const item of establishments) {
    issuedCount += item.issuedCount
    const quantitative = quantitativeIssuedOf(item)
    quantitativeIssuedCount += quantitative
    financialIssuedCount += item.issuedCount - quantitative
    consumedCount += item.consumedCount
    expiredCount += item.expiredCount
    quantitativeConsumedCount += item.quantitativeConsumedCount ?? 0
    for (const statement of item.statements) {
      const cents = statement.totalDueCents
      totalDueCents =
        totalDueCents !== null && typeof cents === 'number' ? totalDueCents + cents : null
    }
  }
  return {
    establishmentCount: countEstablishments(establishments),
    issuedCount,
    financialIssuedCount,
    quantitativeIssuedCount,
    consumedCount,
    expiredCount,
    quantitativeConsumedCount,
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
