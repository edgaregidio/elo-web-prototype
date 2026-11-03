import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from './routes'
import { getUser } from './features/users/api/users-api'
import type { User } from './features/users/types/user.types'
import { createTestQueryClient, paganaUser, renderWithProviders } from './test/renderWithProviders'
import { queryKeys } from './lib/query/query-keys'

// As páginas de usuário são trocadas por marcadores: aqui só importa QUAL delas
// a rota monta, e não o que cada uma busca. Separado de `routes.test.tsx`, que
// substitui `usePermission` e a rede inteira por dublês.
vi.mock('./pages/GavUserPage', () => ({ default: () => <h1>Formulário GAV</h1> }))
vi.mock('./pages/user/UserPage', () => ({ UserPage: () => <h1>Formulário de parceiro</h1> }))
vi.mock('./features/users/api/users-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./features/users/api/users-api')>()),
  getUser: vi.fn(),
}))

const account = (overrides: Partial<User>): User =>
  ({ id: 'u-1', login: 'u@example.com', active: true, ...overrides }) as User

describe('/usuarios/:userId — releitura da conta (PP-203)', () => {
  beforeEach(() => vi.mocked(getUser).mockReset())

  // A releitura depois de uma resposta perdida pode falhar: com a conta já
  // carregada, o formulário fica — o erro é só para quem não tem dados.
  it('releitura que falha com a conta já carregada mantém o formulário', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(getUser)
      .mockResolvedValueOnce(account({ establishmentId: null }))
      .mockRejectedValueOnce(new Error('offline'))
    renderWithProviders(<MainRoutes />, {
      queryClient,
      user: paganaUser({ permissions: ['canManageUsers'] }),
      initialEntries: ['/usuarios/u-1'],
    })
    expect(await screen.findByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()

    void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.users.detail('u-1'))?.status).toBe('error'),
    )
    expect(screen.getByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível carregar o usuário.')).toBeNull()
  })

  it('sem dados, a falha mostra o erro', async () => {
    vi.mocked(getUser).mockRejectedValueOnce(new Error('offline'))
    renderWithProviders(<MainRoutes />, {
      user: paganaUser({ permissions: ['canManageUsers'] }),
      initialEntries: ['/usuarios/u-1'],
    })
    expect(await screen.findByText('Não foi possível carregar o usuário.')).toBeInTheDocument()
  })
})
