import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { getReplayContext } from '../api/sync-ops-api'

/**
 * Limites do servidor e estado REAL do e-mail, lidos a cada abertura da tela
 * (`staleTime: 0`): a confirmação não pode mostrar uma flag de ontem.
 */
export function useReplayContext() {
  return useQuery({
    queryKey: queryKeys.syncOps.replayContext(),
    queryFn: getReplayContext,
    staleTime: 0,
  })
}
