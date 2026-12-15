import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { queryKeys } from '../../../lib/query/query-keys'
import { formatRelative } from '../../../lib/format'
import { listNotifications } from '../api/notifications-api'
import { markRequestsInFlight, useMarkAllRead, useMarkRead } from '../hooks/use-mark-read'
import { useUnreadCount } from '../hooks/use-unread-count'
import { useAuth } from '../../auth/context/use-auth'
import { linkFor } from '../link-for'
import type { NotificationItem } from '../types/notification.types'
import { badgeText, unreadLabel } from '../unread-label'
import { NotificationTypeIcon } from './NotificationTypeIcon'
import { useCanReach } from '../hooks/use-can-reach'
import { usePartnerArea } from '../../auth/permissions/use-partner-area'

const PANEL_LIMIT = 10

/**
 * O `before` de "Marcar todas como lidas": o `createdAt` mais novo da lista
 * carregada. É um instante do SERVIDOR — o mesmo relógio com que ele compara —
 * e cobre exatamente o que a pessoa viu: o que chegar depois continua não
 * lido. O relógio do navegador, adiantado ou atrasado, erraria nos dois
 * sentidos.
 */
function newestCreatedAt(items: readonly NotificationItem[]): string | undefined {
  let newest: string | undefined
  let newestMs = -Infinity
  for (const item of items) {
    const ms = Date.parse(item.createdAt)
    if (ms > newestMs) {
      newestMs = ms
      newest = item.createdAt
    }
  }
  return newest
}

function NotificationPanel({ close, unread }: { close: () => void; unread: number }) {
  const navigate = useNavigate()
  // Conta de parceiro: o MESMO sinal que escolhe o shell (`usePartnerArea`, que
  // vale também antes do `/auth/me`, com o usuário lido só do token). Os
  // destinos são os do Partner Web, nunca telas da GAV (PP-625).
  const partner = usePartnerArea()
  const queryClient = useQueryClient()
  const params = { limit: PANEL_LIMIT }
  const query = useQuery({
    queryKey: queryKeys.notifications.list(params),
    queryFn: async ({ signal }) => {
      const result = await listNotifications(params, { signal })
      // A lista traz o `unreadCount` do chamador inteiro, e o instante em que
      // ela CHEGA é o único em que ele vale: o selo acompanha aqui, sem
      // esperar o próximo poll. Um valor em cache nunca é copiado (ele pode
      // ser mais velho que o poll), e uma marcação em voo — do sino ou da
      // página — deixa esta resposta velha; o `onSettled` dela relê o selo.
      // Cancelada (uma marcação chama `cancelQueries`): a resposta, se ainda
      // chegar, é de antes da marcação e não escreve nada.
      if (!signal.aborted && !markRequestsInFlight(queryClient)) {
        queryClient.setQueryData(queryKeys.notifications.unread(), result.unreadCount)
      }
      return result
    },
    // Abrir o sino sempre relê: com o `staleTime` global (30 s), uma lista
    // ainda fresca em cache esconderia o item que o poll já contou no selo.
    refetchOnMount: 'always',
  })
  const markRead = useMarkRead()
  const markAllRead = useMarkAllRead()
  const canReach = useCanReach()

  // Sem destino (`linkFor` null — tipo que este web não conhece), o clique só
  // marca lida e o painel fica aberto: a pessoa vê o item virar lido.
  const handleItemClick = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate(item.id)
    const href = linkFor(item, { canReach, partner })
    if (!href) return
    close()
    navigate(href)
  }

  // O `before` de "Marcar todas": sem item carregado não há o que a pessoa
  // tenha visto, e sem `before` o servidor marcaria tudo — o botão desliga.
  const newest = newestCreatedAt(query.data?.items ?? [])

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Notificações
        </p>
        <button
          type="button"
          onClick={() => {
            if (newest) markAllRead.mutate(newest)
          }}
          disabled={
            (unread === 0 && !(query.data?.items ?? []).some((n) => !n.readAt)) ||
            !newest ||
            markAllRead.isPending
          }
          className="text-xs font-bold text-primary hover:underline disabled:cursor-default disabled:opacity-45 cursor-pointer"
        >
          Marcar todas como lidas
        </button>
      </div>

      <div className="max-h-96 overflow-y-auto">
        {query.isPending ? (
          <p role="status" className="px-4 py-6 text-center text-sm text-text-muted">
            Carregando notificações...
          </p>
        ) : query.isError ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm font-bold text-red-500">
              Não foi possível carregar as notificações.
            </p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-2 text-sm font-semibold text-primary cursor-pointer"
            >
              Tentar de novo
            </button>
          </div>
        ) : query.data.items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm font-medium text-text-muted">
            Você ainda não tem notificações.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {query.data.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-primary/5 cursor-pointer"
                >
                  <NotificationTypeIcon type={item.type} />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm ${item.readAt ? 'font-semibold text-text-muted' : 'font-bold text-text-base'}`}
                    >
                      {item.title}
                    </span>
                    <span className="block truncate text-xs text-text-muted">{item.body}</span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                      {formatRelative(item.createdAt)}
                    </span>
                  </span>
                  {!item.readAt && (
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                      <span className="sr-only">Não lida</span>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-border px-4 py-3 text-center">
        <Link
          to="/notificacoes"
          onClick={() => close()}
          className="text-sm font-semibold text-primary hover:underline"
        >
          Ver todas
        </Link>
      </div>
    </div>
  )
}

/**
 * O sino do cabeçalho (PP-91): contador com poll leve e painel com as 10
 * mais recentes. `Popover` do headlessui, como `ScopeSummary`: Esc e clique
 * fora fecham, e o foco volta ao botão.
 */
export function NotificationBell() {
  const { user } = useAuth()
  const unreadQuery = useUnreadCount()
  // Com o poll em erro antes de qualquer resposta, `data` some (a semente é
  // só `placeholderData`): o selo fica com o número do `/auth/me`, nunca zero.
  const unread = unreadQuery.data ?? user?.notifications?.unreadCount ?? 0

  return (
    <Popover className="relative">
      <PopoverButton
        aria-label={unreadLabel(unread)}
        title="Notificações"
        className="relative p-2.5 hover:bg-card rounded-xl border border-border text-text-muted hover:text-primary transition-all cursor-pointer active:scale-95 outline-none data-[open]:text-primary"
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-5 text-white"
          >
            {badgeText(unread)}
          </span>
        )}
      </PopoverButton>

      <PopoverPanel
        anchor="bottom end"
        role="dialog"
        aria-label="Notificações"
        className="z-50 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card shadow-xl text-left"
      >
        {({ close }) => <NotificationPanel close={() => close()} unread={unread} />}
      </PopoverPanel>
    </Popover>
  )
}
