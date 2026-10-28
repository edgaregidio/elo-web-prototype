import { useQuery } from '@tanstack/react-query'
import { getUser } from '../users/api/users-api'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'
import { usePermission } from '../auth/hooks/use-permission'

const LOADING_LABEL = 'Carregando...'
const OUT_OF_SCOPE_AUTHOR = 'Outro administrador'
const UNKNOWN_AUTHOR = 'Usuário desconhecido'
export const SYSTEM_ACTOR_LABEL = 'Sistema'
/** Ator humano cujo nome não pode ser lido: `GET /users/{id}` exige
 * `canManageUsers` (no nível da classe do controller), e um 403 tratado ainda
 * aparece no console (PP-108 AC8). */
export const UNNAMED_ACTOR_LABEL = 'Usuário da operação'

/**
 * Nome do ator de uma entrada de auditoria: "Sistema" para `actorUserId`
 * nulo, o nome (ou login, se sem nome) via `GET /users/{id}` em cache —
 * mesmo padrão de `UserPasswordActions.tsx`, mas para um id só por chamada
 * (TanStack dedupe por `queryKey` já evita refazer a mesma busca por linha).
 * Sem `canManageUsers` não há chamada nenhuma: devolve `UNNAMED_ACTOR_LABEL`.
 */
export function useActorLabel(actorUserId: string | null): string {
  const { can } = usePermission()
  const canReadUsers = can('canManageUsers')
  const query = useQuery({
    queryKey: queryKeys.users.label(actorUserId ?? ''),
    queryFn: async () => {
      const actor = await getUser(actorUserId!)
      // Mesmo valor que `useUserLabel` grava na chave compartilhada
      // `users.label`: nome, e-mail (PP-250) e, por último, login.
      return actor.name || actor.email || actor.login
    },
    enabled: actorUserId !== null && canReadUsers,
    retry: false,
    staleTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  })

  if (actorUserId === null) return SYSTEM_ACTOR_LABEL
  if (!canReadUsers) return UNNAMED_ACTOR_LABEL
  if (query.data !== undefined) return query.data
  if (query.isError) {
    const outOfScope =
      query.error instanceof ApiError && (query.error.status === 403 || query.error.status === 404)
    return outOfScope ? OUT_OF_SCOPE_AUTHOR : UNKNOWN_AUTHOR
  }
  return LOADING_LABEL
}
