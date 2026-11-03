import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRead } from '../api/notifications-api'
import { useMarkManyRead, useMarkRead } from './use-mark-read'
import { createTestQueryClient } from '../../../test/renderWithProviders'
import { queryKeys } from '../../../lib/query/query-keys'
import type { NotificationItem, NotificationListResult } from '../types/notification.types'

vi.mock('../api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

function item(id: string, readAt: string | null = null): NotificationItem {
  return {
    id,
    type: 'PASSWORD_RESET_BY_ADMIN',
    title: id,
    body: id,
    data: {},
    relatedEntityType: 'USER',
    relatedEntityId: null,
    readAt,
    createdAt: '2026-10-14T12:00:00.000Z',
  }
}

const LIST_KEY = queryKeys.notifications.list({ limit: 10 })

function setup(items: NotificationItem[], unread: number) {
  const queryClient = createTestQueryClient()
  const list: NotificationListResult = {
    items,
    total: items.length,
    limit: 10,
    offset: 0,
    unreadCount: unread,
  }
  queryClient.setQueryData(LIST_KEY, list)
  queryClient.setQueryData(queryKeys.notifications.unread(), unread)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const readAts = () =>
    Object.fromEntries(
      queryClient
        .getQueryData<NotificationListResult>(LIST_KEY)!
        .items.map((i) => [i.id, i.readAt !== null]),
    )
  const unreadCount = () => queryClient.getQueryData<number>(queryKeys.notifications.unread())
  return { queryClient, wrapper, readAts, unreadCount }
}

describe('useMarkRead / useMarkManyRead', () => {
  afterEach(() => vi.clearAllMocks())

  it('uma marcação que falha desfaz só o seu item, sem apagar o otimista de outra em voo', async () => {
    const { wrapper, readAts, unreadCount } = setup([item('a'), item('b'), item('c')], 3)
    let failA: (reason: Error) => void = () => {}
    vi.mocked(markRead).mockImplementation((id: string) =>
      id === 'a'
        ? new Promise((_resolve, reject) => {
            failA = reject
          })
        : new Promise(() => {}),
    )
    const { result: first } = renderHook(() => useMarkRead(), { wrapper })
    const { result: second } = renderHook(() => useMarkRead(), { wrapper })

    act(() => first.current.mutate('a'))
    await waitFor(() => expect(readAts().a).toBe(true))
    act(() => second.current.mutate('b'))
    await waitFor(() => expect(readAts().b).toBe(true))
    expect(unreadCount()).toBe(1)

    await act(async () => failA(new Error('rede')))
    await waitFor(() => expect(first.current.isError).toBe(true))

    // `a` voltou; `b`, ainda em voo, continua lida (um retrato velho a teria desfeito).
    expect(readAts()).toEqual({ a: false, b: true, c: false })
    expect(unreadCount()).toBe(2)
  })

  it('o contador não desce por um item que já está lido no cache', async () => {
    const { wrapper, unreadCount } = setup([item('a', '2026-10-01T00:00:00.000Z')], 5)
    vi.mocked(markRead).mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useMarkRead(), { wrapper })

    act(() => result.current.mutate('a'))
    await waitFor(() => expect(markRead).toHaveBeenCalled())
    expect(unreadCount()).toBe(5)
  })

  it('marcar várias: se algumas falham, só as que falharam voltam e o erro é um só', async () => {
    const { wrapper, readAts, unreadCount } = setup([item('a'), item('b'), item('c')], 3)
    vi.mocked(markRead).mockImplementation(async (id: string) => {
      if (id === 'b') throw new Error('falhou b')
      return item(id, '2026-10-14T13:00:00.000Z')
    })
    const { result } = renderHook(() => useMarkManyRead(), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync(['a', 'b', 'c'])).rejects.toThrow('falhou b')
    })

    expect(readAts()).toEqual({ a: true, b: false, c: true })
    expect(unreadCount()).toBe(1)
  })

  it('marcar várias duas vezes com o MESMO array: a falha da primeira ainda desfaz o que ela mudou', async () => {
    const { wrapper, readAts, unreadCount } = setup([item('a')], 1)
    let failFirst: (reason: Error) => void = () => {}
    vi.mocked(markRead)
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            failFirst = reject
          }),
      )
      .mockImplementation(() => new Promise(() => {}))
    const { result } = renderHook(() => useMarkManyRead(), { wrapper })
    const ids = ['a']

    act(() => result.current.mutate(ids))
    await waitFor(() => expect(readAts().a).toBe(true))
    act(() => result.current.mutate(ids))
    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(2))
    await act(async () => failFirst(new Error('rede')))

    await waitFor(() => expect(readAts().a).toBe(false))
    expect(unreadCount()).toBe(1)
  })

  it('ao assentar relê só as listas e o contador: a matriz de preferências não depende do lido', async () => {
    const { queryClient, wrapper } = setup([item('a')], 1)
    queryClient.setQueryData(queryKeys.notifications.preferences(), { items: [] })
    vi.mocked(markRead).mockResolvedValue(item('a', '2026-10-14T13:00:00.000Z'))
    const { result } = renderHook(() => useMarkRead(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync('a')
    })

    expect(queryClient.getQueryState(queryKeys.notifications.preferences())?.isInvalidated).toBe(
      false,
    )
    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(queryKeys.notifications.unread())?.isInvalidated).toBe(true)
  })

  it('marcar várias: um id que falha mas já estava lido no cache não sobe o contador', async () => {
    const { wrapper, unreadCount } = setup([item('a', '2026-10-01T00:00:00.000Z'), item('b')], 3)
    vi.mocked(markRead).mockRejectedValue(new Error('falhou'))
    const { result } = renderHook(() => useMarkManyRead(), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync(['a', 'b'])).rejects.toThrow('falhou')
    })

    // Só `b` desceu no otimista; só `b` volta.
    expect(unreadCount()).toBe(3)
  })
})
