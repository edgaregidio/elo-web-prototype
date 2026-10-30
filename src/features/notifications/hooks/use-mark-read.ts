import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { markAllRead, markRead } from '../api/notifications-api'
import type { NotificationListResult } from '../types/notification.types'

type Item = NotificationListResult['items'][number]

/**
 * Quantos PATCH/POST de marcação estão no ar AGORA, por `QueryClient` (um
 * segundo client, como num teste, não enxerga as marcações do outro). Quem copia um
 * `unreadCount` de uma resposta (o poll do selo, o painel do sino) pergunta
 * isto: uma resposta que chega com uma marcação no ar foi contada pelo
 * servidor antes dela e baixaria o otimista. Não é `isMutating`: o
 * `onSettled` (que relê o contador) roda com a mutação ainda pendente, e
 * aquela releitura, já depois da resposta da marcação, precisa valer.
 */
const marksInFlight = new WeakMap<QueryClient, number>()
export function markRequestsInFlight(queryClient: QueryClient): boolean {
  return (marksInFlight.get(queryClient) ?? 0) > 0
}
async function tracked<T>(queryClient: QueryClient, request: () => Promise<T>): Promise<T> {
  marksInFlight.set(queryClient, (marksInFlight.get(queryClient) ?? 0) + 1)
  try {
    return await request()
  } finally {
    marksInFlight.set(queryClient, (marksInFlight.get(queryClient) ?? 1) - 1)
  }
}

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
  queryClient.setQueriesData<NotificationListResult>({ queryKey: LISTS }, (data) => {
    if (!isListResult(data)) return data
    let inList = 0
    const items = data.items.map((item) => {
      if (item.readAt || !mark(item)) return item
      inList += 1
      changed.add(item.id)
      return { ...item, readAt }
    })
    return inList ? { ...data, items, unreadCount: Math.max(0, data.unreadCount - inList) } : data
  })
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
  queryClient.setQueriesData<NotificationListResult>({ queryKey: LISTS }, (data) => {
    if (!isListResult(data)) return data
    let inList = 0
    const items = data.items.map((item) => {
      if (!item.readAt || !ids.has(item.id)) return item
      inList += 1
      return { ...item, readAt: null }
    })
    return inList ? { ...data, items, unreadCount: data.unreadCount + inList } : data
  })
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

/**
 * `createdAt <= before`. Um formato que `Date` não lê dá `NaN`, e a comparação
 * dá falso: o otimista não marca o item, e o refetch ao assentar acerta.
 */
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
    mutationFn: (id: string) => tracked(queryClient, () => markRead(id)),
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
  // Quais ids falharam, pelo objeto de erro relançado: cada chamada lança o
  // seu, então duas chamadas (até com o mesmo array) nunca se confundem.
  const failedBy = useState(() => new WeakMap<object, Set<string>>())[0]
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await tracked(queryClient, () =>
        Promise.allSettled(ids.map((id) => markRead(id))),
      )
      const failed = new Set<string>()
      let firstError: unknown
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') return
        failed.add(ids[index])
        firstError ??= result.reason
      })
      if (failed.size === 0) return
      // O erro relançado é o original: o toast global continua o mesmo.
      // O objeto original (um ApiError, com `op`/`status`), para o toast global
      // achar a mensagem da operação; só um valor primitivo vira Error.
      const error =
        typeof firstError === 'object' && firstError !== null
          ? firstError
          : new Error(String(firstError))
      failedBy.set(error, failed)
      throw error
    },
    onMutate: async (ids) => {
      await cancelInbox(queryClient)
      const wanted = new Set(ids)
      return applyOptimistic(queryClient, (item) => wanted.has(item.id), new Date().toISOString())
    },
    // Só volta o que falhou E que o otimista DESTA chamada mudou: um id que
    // já estava lido no cache não desceu o contador, então não sobe.
    onError: (error, _ids, changed) => {
      const failed = failedBy.get(error)
      if (!changed || !failed) return
      revert(queryClient, new Set([...changed].filter((id) => failed.has(id))))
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
    mutationFn: (before?: string) => tracked(queryClient, () => markAllRead(before)),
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
