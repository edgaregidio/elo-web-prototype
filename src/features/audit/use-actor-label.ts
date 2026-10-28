import { useQuery } from '@tanstack/react-query'
import { getUser } from '../users/api/users-api'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'

const LOADING_LABEL = 'Carregando...'
const OUT_OF_SCOPE_AUTHOR = 'Outro administrador'
const UNKNOWN_AUTHOR = 'Usuário desconhecido'
export const SYSTEM_ACTOR_LABEL = 'Sistema'

/**
 * Nome do ator de uma entrada de auditoria: "Sistema" para `actorUserId`
 * nulo, o nome (ou login, se sem nome) via `GET /users/{id}` em cache —
 * mesmo padrão de `UserPasswordActions.tsx`, mas para um id só por chamada
 * (TanStack dedupe por `queryKey` já evita refazer a mesma busca por linha).
 */
export function useActorLabel(actorUserId: string | null): string {
  const query = useQuery({
    queryKey: queryKeys.users.label(actorUserId ?? ''),
    queryFn: async () => {
      const actor = await getUser(actorUserId!)
      return actor.name || actor.login
    },
    enabled: actorUserId !== null,
    retry: false,
    staleTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  })

  if (actorUserId === null) return SYSTEM_ACTOR_LABEL
  if (query.data !== undefined) return query.data
  if (query.isError) {
    const outOfScope =
      query.error instanceof ApiError && (query.error.status === 403 || query.error.status === 404)
    return outOfScope ? OUT_OF_SCOPE_AUTHOR : UNKNOWN_AUTHOR
  }
  return LOADING_LABEL
}
