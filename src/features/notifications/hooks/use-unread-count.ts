import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/context/use-auth'
import { isStillMine, readSession, type SessionSnapshot } from '../../auth/storage/token-store'
import { SessionGoneError, isSessionUnauthorizedError } from '../../../lib/api/api-client'
import { queryKeys } from '../../../lib/query/query-keys'
import { listNotifications } from '../api/notifications-api'
import { markRequestsInFlight } from './use-mark-read'

export const UNREAD_POLL_MS = 60_000

/**
 * O par que tomou 401 no poll (decisão D, 31/10). Enquanto ele for o guardado,
 * o poll não sai para a rede: a sessão acabou ou o access token venceu, e
 * repetir só dispararia requisições à toa. Qualquer gravação do par (a
 * navegação que renovou, outro login, outra aba) muda a `generation`, e o
 * próximo tique volta a ler.
 */
const pausedBy = new WeakMap<QueryClient, { at: SessionSnapshot; error: unknown }>()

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
      const paused = pausedBy.get(queryClient)
      if (paused && isStillMine(paused.at)) throw paused.error
      pausedBy.delete(queryClient)

      let result: Awaited<ReturnType<typeof listNotifications>>
      try {
        // Decisão do dono (31/10): o poll NÃO renova a sessão (`noRenew`). O
        // par que outro caminho gravou durante o voo e o `SESSION_REVOKED`
        // seguem a regra do api-client; o par vencido volta como 401.
        result = await listNotifications(
          { unread: true, limit: 1 },
          { skipHealthNotification: true, noRenew: true, signal },
        )
      } catch (error) {
        // Pausa no par que está guardado AGORA (o de quem tomou o 401, ou o
        // vazio de quem encerrou): só uma gravação nova o retoma.
        if (isSessionUnauthorizedError(error)) {
          pausedBy.set(queryClient, { at: readSession(), error })
        }
        throw error
      }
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
    // Sem sessão (logout, fim pelo sistema) o poll não roda. Com o par que
    // tomou 401 ainda guardado, o tique não sai para a rede (`pausedBy`).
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
