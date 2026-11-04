import type { ListVouchersResult } from '../../vouchers/api/vouchers-api'

export interface TodaySummary {
  /** Contagem do dia: vem da API, para todo perfil. */
  count: number
  /** Total do dia em centavos: só com a permissão E com o valor na resposta. */
  totalCents?: number
}

/**
 * Resumo do dia (PP-538) lido do bloco `totals` de `GET /vouchers?withTotals=true`
 * (o recorte inteiro do filtro, não só a página). Nada é somado na tela, e a
 * ausência de `sumCents` (a API o omite sem permissão monetária) nunca vira zero.
 *
 * Este é o ponto de troca para `GET /vouchers/summary` (PP-544), quando existir:
 * só a fonte muda, o formato devolvido à tela é o mesmo.
 */
export function summarizeToday(
  result: Pick<ListVouchersResult, 'total' | 'totals'>,
  canViewTotals: boolean,
): TodaySummary {
  const count = result.totals?.count ?? result.total
  const sum = result.totals?.sumCents
  const hasSum = typeof sum === 'number' && Number.isFinite(sum)
  return canViewTotals && hasSum ? { count, totalCents: sum } : { count }
}
