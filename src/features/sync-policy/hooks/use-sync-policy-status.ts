import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { getSyncPolicyStatus } from '../api/sync-policy-api'
import type { SyncPolicyStatusResponse } from '../types/sync-policy.types'

/** Intervalo do polling enquanto o push de uma escrita está a caminho. */
export const POLICY_PUSH_POLL_MS = 5_000

/**
 * Depois disto, a tela para de consultar e mostra "pendente" com a dica do
 * runbook: o push vai e volta em segundos quando o gav-tse está bem, e cada
 * consulta (após 30 s de guarda no servidor) também lê o gav-tse.
 */
export const POLICY_PUSH_WATCH_LIMIT_MS = 120_000

/** A versão que a tela espera ver confirmada, desde quando (relógio do navegador). */
export interface PolicyPushWatch {
  version: number
  since: number
}

/**
 * O push da versão acompanhada já tem desfecho: o status do servidor é de uma
 * versão igual ou MAIS NOVA e não está `PENDING`. Uma versão mais nova (outra
 * escrita, de outra aba) também encerra a espera: a nossa foi superada.
 */
export function policyPushSettled(
  status: SyncPolicyStatusResponse | undefined,
  watch: PolicyPushWatch,
): boolean {
  const version = status?.push.version ?? null
  if (version === null) return false
  // Uma versão MAIS NOVA já publicada: a nossa foi superada, acabou a espera.
  return version > watch.version || (version === watch.version && status!.push.status !== 'PENDING')
}

/**
 * A versão acompanhada, guardada no cache da consulta (sem expirar): a faixa
 * de status do topo e o editor que salvou leem a MESMA.
 */
export function usePolicyPushWatch(): [
  PolicyPushWatch | null,
  (watch: PolicyPushWatch | null) => void,
] {
  const client = useQueryClient()
  const { data = null } = useQuery<PolicyPushWatch | null>({
    queryKey: queryKeys.syncPolicy.watch(),
    queryFn: skipToken,
    initialData: null,
    gcTime: Infinity,
  })
  const set = useCallback(
    (watch: PolicyPushWatch | null) => client.setQueryData(queryKeys.syncPolicy.watch(), watch),
    [client],
  )
  return [data, set]
}

/**
 * `GET /sync-policy/status` (PP-345, D12). Sem escrita acompanhada, uma
 * leitura ao montar. Depois de salvar, a cada {@link POLICY_PUSH_POLL_MS}
 * até o push da versão salva ter desfecho, por no máximo
 * {@link POLICY_PUSH_WATCH_LIMIT_MS}.
 */
export function useSyncPolicyStatus({ enabled }: { enabled: boolean }) {
  const [watch] = usePolicyPushWatch()
  return useQuery({
    queryKey: queryKeys.syncPolicy.status(),
    queryFn: getSyncPolicyStatus,
    enabled,
    // Uma falha aqui é só "status desconhecido": a tela segue.
    retry: false,
    refetchInterval: (query) => {
      if (!watch) return false
      if (policyPushSettled(query.state.data, watch)) return false
      // Callback do TanStack, fora do render: ler o relógio aqui é seguro.
      return Date.now() - watch.since < POLICY_PUSH_WATCH_LIMIT_MS ? POLICY_PUSH_POLL_MS : false
    },
  })
}
