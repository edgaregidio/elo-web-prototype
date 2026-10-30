import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../lib/query/query-keys'

/** Dashboard: o resumo e a série do Início contam vouchers por status. */
const DASHBOARD_COUNTS = new Set(['summary', 'series'])
/**
 * Relatórios que contam vouchers EMITIDOS (o uso divide pelo emitido). Aging e
 * repasse saem do extrato; ranking, do consumo — nenhum dos três muda quando
 * um voucher é emitido ou cancelado antes de consumir.
 */
const REPORT_COUNTS = new Set(['by-benefit', 'usage'])

/**
 * Os números que contam vouchers por status ou por emissão. Toda mutação que
 * muda o status de um voucher chama isto — cancelar, e emitir (uma troca
 * cancela o voucher antigo na mesma transação). Sem isso, voltar ao Início ou
 * a Relatórios mostra o voucher cancelado ainda como disponível até o
 * staleTime vencer. Quem chama NÃO espera o refetch (`void`): um agregado
 * lento não pode segurar o modal aberto depois que a mutação já foi gravada.
 */
export function invalidateVoucherCounts(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      (queryKey[0] === queryKeys.dashboard.all[0] && DASHBOARD_COUNTS.has(String(queryKey[1]))) ||
      (queryKey[0] === queryKeys.reports.all[0] && REPORT_COUNTS.has(String(queryKey[1]))),
  })
}
