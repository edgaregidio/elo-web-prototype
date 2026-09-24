import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** O que o card "Estabelecimentos" mostra. */
export interface EstablishmentCount {
  /** Quantos a API listou — os mesmos que os outros cards somam. */
  listed: number
  /** Quantos desses estão inativos (listados por terem extrato no período). */
  inactive: number
}

/**
 * Conta os estabelecimentos do resumo.
 *
 * O número principal é o de LISTADOS, inativos inclusive: desde o PP-39 a API
 * lista o estabelecimento ativo ou com extrato no período, e os cards de
 * vouchers e o Repasse Acumulado somam todos eles. Contar só os ativos faria
 * o card discordar dos números ao lado; os inativos aparecem à parte, na nota
 * de `inactiveNote`.
 *
 * `=== false` pelo mesmo motivo de `recentBillings`: sem o campo (API anterior
 * ao PP-39), ninguém é inativo.
 */
export function countEstablishments(
  establishments: EstablishmentDashboardSummary[],
): EstablishmentCount {
  return {
    listed: establishments.length,
    inactive: establishments.filter((entry) => entry.active === false).length,
  }
}

/** "1 inativo" / "3 inativos", ou `null` quando não há nenhum. */
export function inactiveNote(inactive: number): string | null {
  if (inactive <= 0) return null
  return `${inactive.toLocaleString('pt-BR')} ${inactive === 1 ? 'inativo' : 'inativos'}`
}
