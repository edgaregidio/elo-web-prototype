import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { markAllRead, markRead } from '../api/notifications-api'
import type { NotificationListResult } from '../types/notification.types'

type Item = NotificationListResult['items'][number]

/**
 * A chave das três marcações: quem copia um `unreadCount` de uma resposta
 * (o painel do sino) pergunta `isMutating` por ela — uma marcação em voo,
 * venha da página ou do sino, deixa essa resposta velha.
 */
export const MARK_READ_KEY = [...queryKeys.notifications.all, 'mark-read'] as const

/** Prefixo de toda lista da caixa em cache (o sino e cada página/filtro). */
const LISTS = [...queryKeys.notifications.all, 'list'] as const

function isListResult(data: unknown): data is NotificationListResult {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as NotificationListResult).items) &&
    typeof (data as NotificationListResult).unreadCount === 'number'
  )
}

/**
 * Marca como lido, em toda lista em cache, os itens não lidos que `mark`
 * aceita, e baixa o contador pela quantidade de itens DISTINTOS que mudaram
 * (nunca abaixo de 0). Devolve os ids que mudaram: é o que o erro desfaz —
 * só eles, e não um retrato inteiro do cache, que sobrescreveria o estado
 * otimista de outra marcação em andamento.
 */
function applyOptimistic(
  queryClient: QueryClient,
  mark: (item: Item) => boolean,
  readAt: string,
): Set<string> {
  const changed = new Set<string>()
  queryClient.setQueriesData<NotificationListResult>(
    { queryKey: LISTS },
    (data) => {
      if (!isListResult(data)) return data
      let inList = 0
      const items = data.items.map((item) => {
        if (item.readAt || !mark(item)) return item
        inList += 1
        changed.add(item.id)
        return { ...item, readAt }
      })
      return inList ? { ...data, items, unreadCount: Math.max(0, data.unreadCount - inList) } : data
    },
  )
  if (changed.size > 0) {
    queryClient.setQueryData<number>(queryKeys.notifications.unread(), (unread) =>
      unread === undefined ? unread : Math.max(0, unread - changed.size),
    )
  }
  return changed
}

/** Desfaz `applyOptimistic` só para `ids`: o item volta a não lido e o contador sobe. */
function revert(queryClient: QueryClient, ids: ReadonlySet<string>) {
  if (ids.size === 0) return
  queryClient.setQueriesData<NotificationListResult>(
    { queryKey: LISTS },
    (data) => {
      if (!isListResult(data)) return data
      let inList = 0
      const items = data.items.map((item) => {
        if (!item.readAt || !ids.has(item.id)) return item
        inList += 1
        return { ...item, readAt: null }
      })
      return inList ? { ...data, items, unreadCount: data.unreadCount + inList } : data
    },
  )
  queryClient.setQueryData<number>(queryKeys.notifications.unread(), (unread) =>
    unread === undefined ? unread : unread + ids.size,
  )
}

/**
 * O que uma marcação muda: as listas e o contador. A matriz de preferências
 * fica de fora — não depende do lido, e relê-la a cada clique era um GET a
 * mais por marcação.
 */
function invalidateInbox(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: LISTS }),
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unread() }),
  ])
}

async function cancelInbox(queryClient: QueryClient) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: LISTS }),
    queryClient.cancelQueries({ queryKey: queryKeys.notifications.unread() }),
  ])
}

/** O instante `before` como número; `NaN` se a API mandar um formato que `Date` não lê. */
function atOrBefore(createdAt: string, before: string): boolean {
  return Date.parse(createdAt) <= Date.parse(before)
}

/**
 * `PATCH /notifications/{id}/read`, otimista: o item fica lido e o contador
 * cai na hora; no erro, só aquele item volta. `onError` só desfaz — o toast
 * é o default global do `MutationCache` (um só, por isso sem
 * `skipGlobalErrorToast`). Ao assentar, relê a caixa inteira.
 */
export function useMarkRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: MARK_READ_KEY,
    mutationFn: (id: string) => markRead(id),
    onMutate: async (id) => {
      await cancelInbox(queryClient)
      return applyOptimistic(queryClient, (item) => item.id === id, new Date().toISOString())
    },
    onError: (_error, _id, changed) => {
      if (changed) revert(queryClient, changed)
    },
    onSettled: () => invalidateInbox(queryClient),
  })
}

/**
 * Marca VÁRIAS como lidas ("Marcar selecionadas"): um PATCH por id, em
 * paralelo, mas uma mutação só — um único toast se algum falhar, e só os
 * ids que falharam voltam a não lidos (os que deram certo ficam lidos).
 */
export function useMarkManyRead() {
  const queryClient = useQueryClient()
  // O que o otimista de CADA chamada mudou, pela identidade do array de ids
  // (o mesmo objeto chega ao `onMutate` e ao `mutationFn`).
  const changedBy = useRef(new WeakMap<string[], Set<string>>()).current
  return useMutation({
    mutationKey: MARK_READ_KEY,
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(ids.map((id) => markRead(id)))
      const changed = changedBy.get(ids) ?? new Set<string>()
      const failed = new Set<string>()
      let firstError: unknown
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') return
        // Só volta o que falhou E que o otimista desta chamada mudou: um id
        // que já estava lido no cache não desceu o contador, então não sobe.
        if (changed.has(ids[index])) failed.add(ids[index])
        firstError ??= result.reason
      })
      if (firstError !== undefined) {
        revert(queryClient, failed)
        throw firstError
      }
    },
    onMutate: async (ids) => {
      await cancelInbox(queryClient)
      const wanted = new Set(ids)
      changedBy.set(
        ids,
        applyOptimistic(queryClient, (item) => wanted.has(item.id), new Date().toISOString()),
      )
    },
    onSettled: () => invalidateInbox(queryClient),
  })
}

/**
 * `POST /notifications/read-all` com `before` (o `createdAt` mais novo da
 * lista que o painel mostra, um instante do servidor): só o que já estava
 * na tela fica lido; um item que chegou depois continua não lido. Otimista
 * como `useMarkRead`: o contador cai só pelos itens que `before` alcança e
 * que estão em cache — nunca vai a zero por decreto — e o refetch ao assentar
 * acerta o resto.
 */
export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: MARK_READ_KEY,
    mutationFn: (before?: string) => markAllRead(before),
    onMutate: async (before) => {
      await cancelInbox(queryClient)
      return applyOptimistic(
        queryClient,
        (item) => !before || atOrBefore(item.createdAt, before),
        new Date().toISOString(),
      )
    },
    onError: (_error, _before, changed) => {
      if (changed) revert(queryClient, changed)
    },
    onSettled: () => invalidateInbox(queryClient),
  })
}
