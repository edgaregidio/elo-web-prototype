import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Os números do Início que contam vouchers por status (resumo e série do
 * dashboard). Toda mutação que muda o status de um voucher chama isto —
 * cancelar, e emitir (uma troca cancela o voucher antigo na mesma transação).
 * Sem isso, voltar ao Início mostra o voucher cancelado ainda como disponível
 * até o staleTime vencer. O aging do Início sai do extrato, não do status do
 * voucher, e por isso fica de fora.
 */
export function invalidateVoucherCounts(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all })
}
