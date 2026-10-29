import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTeam } from './use-team'
import { listTeam } from '../api/team-api'

const auth = vi.hoisted(() => ({
  user: { establishmentId: 'est-1' } as { establishmentId: string | null } | null,
}))
vi.mock('../../auth/context/use-auth', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('../api/team-api', () => ({ listTeam: vi.fn() }))

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

beforeEach(() => {
  vi.resetAllMocks()
  auth.user = { establishmentId: 'est-1' }
  vi.mocked(listTeam).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
})

describe('useTeam (PP-646)', () => {
  it('consulta o estabelecimento da sessão com os parâmetros recebidos', async () => {
    const params = { search: 'ana', active: true, limit: 10, offset: 20 }
    const { result } = renderHook(() => useTeam(params), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(listTeam).toHaveBeenCalledWith('est-1', params)
  })

  it('sem estabelecimento na sessão não consulta', () => {
    auth.user = { establishmentId: null }
    renderHook(() => useTeam({ limit: 10, offset: 0 }), { wrapper })
    expect(listTeam).not.toHaveBeenCalled()
  })

  it('parâmetros diferentes consultam de novo (chave própria)', async () => {
    const { result, rerender } = renderHook(({ offset }) => useTeam({ limit: 10, offset }), {
      wrapper,
      initialProps: { offset: 0 },
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    rerender({ offset: 10 })
    await waitFor(() => expect(listTeam).toHaveBeenCalledTimes(2))
    expect(vi.mocked(listTeam).mock.calls[1]![1]).toMatchObject({ offset: 10 })
  })
})
