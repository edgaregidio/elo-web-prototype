import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { markAllRead, markRead } from '../api/notifications-api'
import type { NotificationListResult } from '../types/notification.types'

type ListSnapshot = [readonly unknown[], NotificationListResult | undefined][]

interface Snapshot {
  lists: ListSnapshot
  unread: number | undefined
}

function isListResult(data: unknown): data is NotificationListResult {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as NotificationListResult).items) &&
    typeof (data as NotificationListResult).unreadCount === 'number'
  )
}

/** Tudo da caixa que há em cache, para desfazer no erro. */
function snapshot(queryClient: QueryClient): Snapshot {
  return {
    lists: queryClient
      .getQueriesData<NotificationListResult>({ queryKey: queryKeys.notifications.all })
      .filter(([, data]) => isListResult(data)),
    unread: queryClient.getQueryData<number>(queryKeys.notifications.unread()),
  }
}

function restore(queryClient: QueryClient, snap: Snapshot) {
  for (const [key, data] of snap.lists) queryClient.setQueryData(key, data)
  queryClient.setQueryData(queryKeys.notifications.unread(), snap.unread)
}

/**
 * Reescreve toda lista em cache e o contador: `mark(item)` diz se o item
 * passa a lido; `unreadDelta` é quanto o contador cai (nunca abaixo de 0).
 */
function applyOptimistic(
  queryClient: QueryClient,
  mark: (item: NotificationListResult['items'][number]) => boolean,
  unreadDelta: (unread: number) => number,
  readAt: string,
) {
  queryClient.setQueriesData<NotificationListResult>(
    { queryKey: queryKeys.notifications.all },
    (data) => {
      if (!isListResult(data)) return data
      let changed = 0
      const items = data.items.map((item) => {
        if (item.readAt || !mark(item)) return item
        changed += 1
        return { ...item, readAt }
      })
      return changed
        ? { ...data, items, unreadCount: Math.max(0, data.unreadCount - changed) }
        : data
    },
  )
  queryClient.setQueryData<number>(queryKeys.notifications.unread(), (unread) =>
    unread === undefined ? unread : Math.max(0, unreadDelta(unread)),
  )
}

/**
 * `PATCH /notifications/{id}/read`, otimista: o item fica lido e o contador
 * cai na hora; no erro, tudo volta ao que era. `onError` só desfaz — o toast
 * é o default global do `MutationCache` (um só, por isso sem
 * `skipGlobalErrorToast`). Ao assentar, relê a caixa inteira.
 */
export function useMarkRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => markRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.all })
      const snap = snapshot(queryClient)
      const wasUnread = snap.lists.some(([, data]) =>
        data?.items.some((item) => item.id === id && !item.readAt),
      )
      applyOptimistic(
        queryClient,
        (item) => item.id === id,
        (unread) => (wasUnread ? unread - 1 : unread),
        new Date().toISOString(),
      )
      return snap
    },
    onError: (_error, _id, snap) => {
      if (snap) restore(queryClient, snap)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all }),
  })
}

/**
 * `POST /notifications/read-all` com `before` (o instante em que o painel
 * abriu): só o que já estava na tela fica lido; um item que chegou depois
 * continua não lido. Otimista como `useMarkRead`.
 */
export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (before?: string) => markAllRead(before),
    onMutate: async (before) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.all })
      const snap = snapshot(queryClient)
      applyOptimistic(
        queryClient,
        (item) => !before || item.createdAt <= before,
        () => 0,
        new Date().toISOString(),
      )
      return snap
    },
    onError: (_error, _before, snap) => {
      if (snap) restore(queryClient, snap)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all }),
  })
}
