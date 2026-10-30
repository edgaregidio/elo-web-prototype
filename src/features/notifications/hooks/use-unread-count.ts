import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/context/use-auth'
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
      const result = await listNotifications(
        { unread: true, limit: 1 },
        { skipHealthNotification: true, signal },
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
