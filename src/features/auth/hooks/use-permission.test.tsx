import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextType } from '../context/auth-context'
import type { User } from '../types/auth.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { listPermissions } from '../api/permissions-api'
import { usePermission } from './use-permission'

vi.mock('../api/permissions-api', () => ({ listPermissions: vi.fn() }))

const mockedList = vi.mocked(listPermissions)

const USER: User = {
  id: 'u1',
  tenant: 'gav',
  establishmentId: null,
  permissions: ['canManageUsers'],
  pagana: false,
}

const CATALOG = [
  {
    name: 'canManageUsers' as const,
    scope: 'gav' as const,
    channel: 'web' as const,
    exposesMonetaryTotals: false,
    description: '',
  },
]

function setup({ noActiveMembership = false }: { noActiveMembership?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const auth: AuthContextType = {
    user: USER,
    isAuthenticated: true,
    isInitializing: false,
    isLoggingIn: false,
    loginError: null,
    noActiveMembership,
    login: async () => 'session' as const,
    pendingPasswordChange: null,
    completePasswordChange: async () => {},
    cancelPasswordChange: () => {},
    isSameAsCurrent: () => false,
    changeOwnPassword: async () => {},
    writeOwnAccount: async (write) => ({
      sessionEnded: false,
      result: await write({
        session: { tokens: null, generation: 0, owner: null },
        save: () => {},
        clear: () => {},
      }),
    }),
    sessionNotice: null,
    restoreFailed: false,
    retrySessionRestore: () => {},
    dismissRestoreNotice: () => {},
    logout: () => {},
    refreshProfile: async () => {},
    settleSessionAfterEmailConfirm: async () => 'alive' as const,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
    </QueryClientProvider>
  )
  return { queryClient, ...renderHook(() => usePermission(), { wrapper }) }
}

afterEach(() => vi.clearAllMocks())

describe('usePermission', () => {
  it('a failed background refetch keeps the cached catalog usable (not a fatal error)', async () => {
    mockedList.mockResolvedValueOnce(CATALOG)
    const { result, queryClient } = setup()
    await waitFor(() => expect(result.current.can('canManageUsers')).toBe(true))

    mockedList.mockRejectedValueOnce(new Error('network'))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: queryKeys.permissions.list() })
    })
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.permissions.list())?.status).toBe('error'),
    )
    await act(async () => {})

    expect(result.current.hasPermissionsCatalogError).toBe(false)
    expect(result.current.can('canManageUsers')).toBe(true)
  })

  it('a failed first load is a fatal error', async () => {
    mockedList.mockRejectedValueOnce(new Error('network'))
    const { result } = setup()
    await waitFor(() => expect(result.current.hasPermissionsCatalogError).toBe(true))
  })

  it('does not fetch the catalog for a session without an active membership', async () => {
    mockedList.mockResolvedValue(CATALOG)
    setup({ noActiveMembership: true })
    await new Promise((r) => setTimeout(r, 0))
    expect(mockedList).not.toHaveBeenCalled()
  })

  it('keeps `can` and `hasPermission` stable across re-renders', async () => {
    mockedList.mockResolvedValueOnce(CATALOG)
    const { result, rerender } = setup()
    await waitFor(() => expect(result.current.can('canManageUsers')).toBe(true))
    const { can, hasPermission } = result.current
    rerender()
    expect(result.current.can).toBe(can)
    expect(result.current.hasPermission).toBe(hasPermission)
  })
})
