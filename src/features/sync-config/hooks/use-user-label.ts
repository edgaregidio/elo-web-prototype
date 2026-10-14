import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { getUser } from '../../users/api/users-api'

/**
 * O nome de quem salvou o rascunho ou publicou a versão. A API de
 * `/sync-config` manda só o UUID (`updatedBy`/`publishedBy`); o nome sai da
 * mesma consulta de rótulo de autor que a trilha de senhas e os pedidos de
 * permissão usam (`users.label`, `GET /users/:id`), em cache.
 *
 * `undefined` enquanto carrega, se a leitura falhou (403/404: autor fora do
 * alcance) ou sem id: quem exibe simplesmente omite o "por …" — nunca mostra
 * o UUID cru nem inventa um nome.
 */
export function useUserLabel(userId: string | null | undefined): string | undefined {
  const { data } = useQuery({
    queryKey: queryKeys.users.label(userId ?? ''),
    queryFn: async () => {
      const user = await getUser(userId!)
      // Nome vazio ("") cai para o e-mail (PP-250: a identidade) e, numa conta
      // legada sem e-mail, para o login: nunca um rótulo em branco.
      return user.name || user.email || user.login
    },
    enabled: !!userId,
    retry: false,
    // Nome de autor quase não muda: não refaz a cada foco nem a cada visita.
    staleTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  })
  return data || undefined
}
