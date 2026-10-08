import { useMutation } from '@tanstack/react-query'
import { requestReplay } from '../api/sync-ops-api'
import type { ReplayRequest } from '../types/sync-ops.types'

/**
 * `POST /sync-ops/replay`. O erro é tratado LOCALMENTE, dentro do diálogo de
 * confirmação (a tela lê `mutation.error`), por isso
 * `skipGlobalErrorToast`: sem a flag o default global do `MutationCache`
 * mostraria também um toast que não deveria existir.
 */
export function useRequestReplay() {
  return useMutation({
    // Lambda, não a função crua: o TanStack v5 passa um segundo argumento
    // (o contexto da mutation) que não tem nada a ver com o pedido.
    mutationFn: (request: ReplayRequest) => requestReplay(request),
    meta: { skipGlobalErrorToast: true },
  })
}
