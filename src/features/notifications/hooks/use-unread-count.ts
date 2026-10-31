import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/context/use-auth'
import { readSession } from '../../auth/storage/token-store'
import { SessionGoneError } from '../../../lib/api/api-client'
import { queryKeys } from '../../../lib/query/query-keys'
import { listNotifications } from '../api/notifications-api'
import { markRequestsInFlight } from './use-mark-read'

export const UNREAD_POLL_MS = 60_000

/**
 * O contador do sino (PP-91): `GET /notifications?unread=true&limit=1`, só
 * pelo `unreadCount`, a cada minuto com a aba visível. Mostra o número
 * que o `/auth/me` trouxe (`user.notifications.unreadCount`) até a primeira
 * resposta chegar — o selo nunca pisca zero. `/auth/me` não é uma query, por
 * isso o contador é uma query própria, semeada dele.
 *
 * O poll vai com `skipHealthNotification`: uma API fora do ar não pode
 * levantar o banner de indisponibilidade a cada minuto em todas as telas.
 */
export function useUnreadCount() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const seed = user?.notifications?.unreadCount

  return useQuery({
    queryKey: queryKeys.notifications.unread(),
    queryFn: async ({ signal }) => {
      // Sem par guardado, não há sessão: o tique não sai para a rede (o
      // `user` do provider pode ainda não ter virado `null`).
      if (!readSession().tokens) throw new SessionGoneError()
      // Decisão do dono (31/10): o poll NÃO renova a sessão (`noRenew`): o
      // par vencido volta como 401, e enquanto ele for o guardado o api-client
      // devolve o mesmo 401 sem sair para a rede. O par que outro caminho
      // gravou e o `SESSION_REVOKED` seguem a regra de toda requisição.
      const result = await listNotifications(
        { unread: true, limit: 1 },
        { skipHealthNotification: true, noRenew: true, signal },
      )
      // Uma marcação em voo (otimista) é mais nova que esta resposta, que o
      // servidor contou antes do PATCH: fica o valor em cache, e o
      // `onSettled` da marcação relê o contador.
      if (markRequestsInFlight(queryClient)) {
        return (
          queryClient.getQueryData<number>(queryKeys.notifications.unread()) ?? result.unreadCount
        )
      }
      return result.unreadCount
    },
    // Sem sessão (logout, fim pelo sistema) o poll não roda.
    enabled: user != null,
    refetchInterval: UNREAD_POLL_MS,
    refetchIntervalInBackground: false,
    // A semente do `/auth/me` é só o que se mostra enquanto a primeira
    // resposta não chega (`placeholderData`, e não `initialData`: ela não é
    // dado em cache, não "envelhece" nem é ignorada se o perfil só chegar
    // depois da query). `undefined` aqui é "sem semente", não "zero".
    placeholderData: seed,
  })
}
