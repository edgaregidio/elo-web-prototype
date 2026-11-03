import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** O que o card "Estabelecimentos ativos" mostra. */
export interface EstablishmentCount {
  /** Quantos a API listou — os mesmos que os outros cards somam. */
  listed: number
  /** Quantos desses estão ativos: o número do card (AC2 do PP-106, escopo W4). */
  active: number
  /** Quantos estão inativos (listados só por terem extrato no período). */
  inactive: number
}

/**
 * Conta os estabelecimentos do resumo.
 *
 * O número principal é o de ATIVOS (AC2 do PP-106: "conta só ativos e
 * respeita o mês escolhido", escopo W4). Desde o PP-39 a API também lista o
 * inativo que tem extrato no período, e os cards de vouchers e de repasse o
 * somam — por isso a decisão de 24/09 mostrava os listados. Para as somas ao
 * lado continuarem explicáveis, os inativos listados vão à parte, na nota de
 * `inactiveNote` ("+N inativos com extrato no período").
 */
export function countEstablishments(
  establishments: EstablishmentDashboardSummary[],
): EstablishmentCount {
  const inactive = establishments.filter((entry) => !entry.active).length
  return { listed: establishments.length, active: establishments.length - inactive, inactive }
}

/** "+1 inativo com extrato no período" / "+3 inativos ...", ou `null` sem nenhum. */
export function inactiveNote(inactive: number): string | null {
  if (inactive <= 0) return null
  return `+${inactive.toLocaleString('pt-BR')} ${inactive === 1 ? 'inativo' : 'inativos'} com extrato no período`
}
