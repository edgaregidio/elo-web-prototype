import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listNotifications } from '../api/notifications-api'
import { UNREAD_POLL_MS, useUnreadCount } from './use-unread-count'
import { AuthContext } from '../../auth/context/auth-context'
import type { User } from '../../auth/types/auth.types'
import { createTestQueryClient, paganaUser, testAuthValue } from '../../../test/renderWithProviders'
import { SessionGoneError } from '../../../lib/api/api-client'
import { httpError } from '../../../lib/errors/factory'

vi.mock('../api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

const page = (unreadCount: number) => ({ items: [], total: 0, limit: 1, offset: 0, unreadCount })

/** Monta o hook com o usuário trocável (o logout é `rerender` com `null`). */
function setup(initialUser: User | null) {
  const queryClient = createTestQueryClient()
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, refetchOnMount: true },
  })
  let user = initialUser
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={testAuthValue(user)}>{children}</AuthContext.Provider>
    </QueryClientProvider>
  )
  const view = renderHook(() => useUnreadCount(), { wrapper })
  return {
    ...view,
    logout: () => {
      user = null
      view.rerender()
    },
  }
}

describe('useUnreadCount — decisão D (31/10): o poll não roda com a sessão finalizada', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('a sessão que sumiu (SessionGoneError) para o poll', async () => {
    vi.mocked(listNotifications).mockRejectedValue(new SessionGoneError())
    setup(paganaUser())
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(3 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(1)
  })

  it('o logout para o poll', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page(1))
    const { logout } = setup(paganaUser())
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(2)

    logout()
    await vi.advanceTimersByTimeAsync(3 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(2)
  })

  it('parado por um 401, volta ao ritmo de 60 s quando uma leitura dá certo', async () => {
    vi.mocked(listNotifications).mockRejectedValueOnce(
      httpError('notification.list', 401, { technicalMessage: 'expirado', code: 'TOKEN_EXPIRED' }),
    )
    const { result } = setup(paganaUser())
    await waitFor(() => expect(result.current.isError).toBe(true))
    await vi.advanceTimersByTimeAsync(2 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(1)

    // A leitura que dá certo (foco da janela, a marcação que relê) limpa o erro.
    vi.mocked(listNotifications).mockResolvedValue(page(4))
    await act(async () => {
      await result.current.refetch()
    })
    await waitFor(() => expect(result.current.data).toBe(4))
    await vi.advanceTimersByTimeAsync(UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(3)
  })

  it('um erro que não é de sessão (500) não para o poll', async () => {
    vi.mocked(listNotifications).mockRejectedValue(
      httpError('notification.list', 500, { technicalMessage: 'falhou' }),
    )
    const { result } = setup(paganaUser())
    await waitFor(() => expect(result.current.isError).toBe(true))
    const calls = vi.mocked(listNotifications).mock.calls.length
    await vi.advanceTimersByTimeAsync(UNREAD_POLL_MS)
    expect(vi.mocked(listNotifications).mock.calls.length).toBeGreaterThan(calls)
  })
})
