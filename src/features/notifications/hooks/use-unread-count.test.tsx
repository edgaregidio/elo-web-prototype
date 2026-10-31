import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listNotifications } from '../api/notifications-api'
import { UNREAD_POLL_MS, useUnreadCount } from './use-unread-count'
import { AuthContext } from '../../auth/context/auth-context'
import type { User } from '../../auth/types/auth.types'
import { createTestQueryClient, paganaUser, testAuthValue } from '../../../test/renderWithProviders'
import { clearTokens, saveTokens } from '../../auth/storage/token-store'
import { httpError } from '../../../lib/errors/factory'

vi.mock('../api/notifications-api', () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

const expired = () =>
  httpError('notification.list', 401, { technicalMessage: 'expirado', code: 'TOKEN_EXPIRED' })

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
    saveTokens({ accessToken: 'access-inicial', refreshToken: 'refresh-inicial' })
  })
  afterEach(() => {
    clearTokens()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('sem par guardado (o provider ainda não soube do fim), o tique não sai para a rede', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page(1))
    const { result } = setup(paganaUser())
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(1))

    clearTokens()
    await vi.advanceTimersByTimeAsync(3 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(1)
    expect(result.current.data).toBe(1)
  })

  it('o 401 que encerrou a sessão (par já limpo) não deixa o poll voltar', async () => {
    vi.mocked(listNotifications).mockImplementationOnce(async () => {
      // O api-client encerrou a sessão (SESSION_REVOKED) antes de devolver o 401.
      clearTokens('session_revoked')
      throw expired()
    })
    setup(paganaUser())
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(3 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(1)
  })

  it('o poll vai com noRenew', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page(2))
    setup(paganaUser())
    await waitFor(() =>
      expect(listNotifications).toHaveBeenCalledWith(
        { unread: true, limit: 1 },
        expect.objectContaining({ noRenew: true, skipHealthNotification: true }),
      ),
    )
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

  it('parado por um 401, não sai para a rede até o par mudar; o par renovado pela navegação o retoma', async () => {
    vi.mocked(listNotifications).mockRejectedValueOnce(expired()).mockResolvedValue(page(4))
    const { result } = setup(paganaUser())
    await waitFor(() => expect(result.current.isError).toBe(true))
    await vi.advanceTimersByTimeAsync(3 * UNREAD_POLL_MS)
    expect(listNotifications).toHaveBeenCalledTimes(1)

    // Outra tela renovou a sessão: o próximo tique volta a ler, sozinho.
    saveTokens({ accessToken: 'access-renovado', refreshToken: 'refresh-renovado' })
    await vi.advanceTimersByTimeAsync(UNREAD_POLL_MS)
    await waitFor(() => expect(result.current.data).toBe(4))
    expect(listNotifications).toHaveBeenCalledTimes(2)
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
