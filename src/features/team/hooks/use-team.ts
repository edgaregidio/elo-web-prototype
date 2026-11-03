import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { useAuth } from '../../auth/context/use-auth'
import { listTeam } from '../api/team-api'
import type { ListTeamParams } from '../types/team.types'

/**
 * PP-646. A equipe do estabelecimento da sessão (`user.establishmentId`). A
 * busca já chega debounced (`useListState`); a chave leva todos os parâmetros,
 * então filtros diferentes nunca compartilham cache.
 */
export function useTeam(params: ListTeamParams, options: { enabled?: boolean } = {}) {
  const { user } = useAuth()
  const establishmentId = user?.establishmentId ?? user?.establishment?.id ?? null
  return useQuery({
    queryKey: queryKeys.team.list({ establishmentId, ...params }),
    queryFn: () => listTeam(establishmentId!, params),
    enabled: Boolean(establishmentId) && (options.enabled ?? true),
  })
}
