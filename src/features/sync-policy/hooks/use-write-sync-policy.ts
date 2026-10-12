import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { notify } from '../../../components/@core/CustomToast'
import { normalizeError } from '../../../lib/errors/normalizeError'
import { queryKeys } from '../../../lib/query/query-keys'
import { writeCompanySyncPolicy, writeUnitSyncPolicy } from '../api/sync-policy-api'
import type { WriteSyncPolicyBody } from '../types/sync-policy.types'
import { usePolicyPushWatch } from './use-sync-policy-status'

export type PolicyTarget = { kind: 'company'; id: string } | { kind: 'unit'; id: string }

/**
 * Grava a política de uma empresa ou unidade (PP-345).
 *
 * O erro é tratado NO FORMULÁRIO (a mensagem segura de `normalizeError`), não
 * em toast: por isso `meta: { skipGlobalErrorToast: true }` — sem a flag, o
 * toast global do `MutationCache` dispararia também.
 *
 * Depois de salvar: acompanha a versão devolvida pelo PUT (a faixa de status
 * e o editor mostram o push dela) e relê empresas/unidades, cujo `policy`,
 * `policyRow` e `scopeEntry` mudaram.
 */
export function useWriteSyncPolicy(target: PolicyTarget) {
  const client = useQueryClient()
  const [, setWatch] = usePolicyPushWatch()
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (body: WriteSyncPolicyBody) =>
      target.kind === 'company'
        ? writeCompanySyncPolicy(target.id, body)
        : writeUnitSyncPolicy(target.id, body),
    meta: { skipGlobalErrorToast: true },
    onMutate: () => setError(null),
    onSuccess: async (response) => {
      setWatch({ version: response.version, since: Date.now() })
      notify.success('Política salva', 'O envio ao gav-tse acontece em seguida.')
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.companies.all }),
        client.invalidateQueries({ queryKey: queryKeys.syncPolicy.status() }),
      ])
    },
    onError: (err) => setError(normalizeError(err).message),
  })

  return { ...mutation, error }
}
