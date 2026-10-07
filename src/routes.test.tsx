import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from './routes'
import { getUser } from './features/users/api/users-api'
import type { User } from './features/users/types/user.types'
import { SidebarLeft } from './components/@core/SidebarLeft'
import { createTestQueryClient, paganaUser, renderWithProviders } from './test/renderWithProviders'
import { queryKeys } from './lib/query/query-keys'

// As páginas de usuário são trocadas por marcadores: aqui só importa QUAL delas
// a rota monta, e não o que cada uma busca.
vi.mock('./pages/GavUserPage', () => ({ default: () => <h1>Formulário GAV</h1> }))
vi.mock('./pages/UserCreatePage', () => ({ default: () => <h1>Formulário de parceiro</h1> }))
vi.mock('./pages/Partners', () => ({ Partners: () => <h1>Lista de parceiros</h1> }))
vi.mock('./pages/Users', () => ({ Users: () => <h1>Lista de usuários</h1> }))
vi.mock('./pages/GrantRequests', () => ({
  GrantRequests: () => <h1>Solicitações de permissão</h1>,
}))
vi.mock('./features/users/api/users-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./features/users/api/users-api')>()),
  getUser: vi.fn(),
}))

describe('RBAC routes', () => {
  it('encaminha conta sem permissões para uma tela neutra, sem loop', async () => {
    renderWithProviders(<MainRoutes />, { user: paganaUser({ pagana: false, permissions: [] }) })
    expect(
      await screen.findByRole('heading', { name: 'Sem acesso à plataforma' }),
    ).toBeInTheDocument()
  })
  it('oculta Vouchers do menu sem as permissões exigidas pela rota', () => {
    renderWithProviders(
      <SidebarLeft
        isOpen={false}
        isRetracted={false}
        toggleMobile={() => {}}
        toggleRetract={() => {}}
      />,
      { user: paganaUser({ pagana: false, permissions: ['canManageUsers'] }) },
    )
    expect(screen.queryByText('Vouchers')).not.toBeInTheDocument()
    expect(screen.getByText('Usuários')).toBeInTheDocument()
  })

  describe('/grant-requests', () => {
    // O gate é o da flag com que a API lista os pedidos (`canManageUsers`).
    it('abre para quem gerencia usuários e aprova solicitações, sem canManageMasterData', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({
          pagana: false,
          permissions: ['canManageUsers', 'canApproveGrantRequests'],
        }),
        initialEntries: ['/grant-requests'],
      })
      expect(
        await screen.findByRole('heading', { name: 'Solicitações de permissão' }),
      ).toBeInTheDocument()
    })

    // Quem pede precisa acompanhar e cancelar o próprio pedido: a API lista e
    // cancela só com `canManageUsers`.
    it('abre para quem gerencia usuários mesmo sem aprovar, com a entrada no menu', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ pagana: false, permissions: ['canManageUsers'] }),
        initialEntries: ['/grant-requests'],
      })
      expect(
        await screen.findByRole('heading', { name: 'Solicitações de permissão' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Solicitações')).toBeInTheDocument()
    })

    it('fecha para quem gerencia cadastros mas não usuários', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ pagana: false, permissions: ['canManageMasterData'] }),
        initialEntries: ['/grant-requests'],
      })
      // Sem a flag, cai na primeira rota liberada (parceiros), não na tela.
      await screen.findByRole('heading', { name: 'Lista de parceiros' })
      expect(
        screen.queryByRole('heading', { name: 'Solicitações de permissão' }),
      ).not.toBeInTheDocument()
      expect(screen.queryByText('Solicitações')).not.toBeInTheDocument()
    })

    it('não mostra a entrada no menu para conta de estabelecimento', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({
          pagana: false,
          permissions: ['canManageUsers'],
          establishmentId: 'est-1',
        }),
        initialEntries: ['/users'],
      })
      await screen.findByText('Usuários')
      expect(screen.queryByText('Solicitações')).not.toBeInTheDocument()
    })
  })

  describe('rotas de usuário', () => {
    const account = (overrides: Partial<User>): User =>
      ({ id: 'u-1', login: 'u@example.com', active: true, ...overrides }) as User

    beforeEach(() => vi.mocked(getUser).mockReset())

    // `canManageUsers` também é flag de parceiro: sem este gate, um admin de
    // parceiro abriria o formulário de conta central por link direto.
    it('/users/gav/new pede canManageMasterData, como o botão que leva a ela', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ pagana: false, permissions: ['canManageUsers'] }),
        initialEntries: ['/users/gav/new'],
      })
      expect(await screen.findByRole('heading', { name: 'Lista de usuários' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Formulário GAV' })).not.toBeInTheDocument()
    })

    it('/users/gav/new abre para quem gerencia cadastros', async () => {
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ pagana: false, permissions: ['canManageUsers', 'canManageMasterData'] }),
        initialEntries: ['/users/gav/new'],
      })
      expect(await screen.findByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()
    })

    it('/users/:userId abre uma conta de estabelecimento no formulário de parceiro', async () => {
      vi.mocked(getUser).mockResolvedValue(account({ establishmentId: 'est-1' }))
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ permissions: ['canManageUsers'] }),
        initialEntries: ['/users/u-1'],
      })
      expect(
        await screen.findByRole('heading', { name: 'Formulário de parceiro' }),
      ).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Formulário GAV' })).not.toBeInTheDocument()
    })

    it('/users/:userId abre uma conta central no formulário GAV', async () => {
      vi.mocked(getUser).mockResolvedValue(account({ establishmentId: null }))
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ permissions: ['canManageUsers'] }),
        initialEntries: ['/users/u-1'],
      })
      expect(await screen.findByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()
    })

    // A releitura depois de uma resposta perdida (PP-203) pode falhar: com a
    // conta já carregada, o formulário fica — o erro é só para quem não tem dados.
    it('/users/:userId: releitura que falha com a conta já carregada mantém o formulário', async () => {
      const queryClient = createTestQueryClient()
      vi.mocked(getUser)
        .mockResolvedValueOnce(account({ establishmentId: null }))
        .mockRejectedValueOnce(new Error('offline'))
      renderWithProviders(<MainRoutes />, {
        queryClient,
        user: paganaUser({ permissions: ['canManageUsers'] }),
        initialEntries: ['/users/u-1'],
      })
      expect(await screen.findByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()

      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail('u-1') })
      await waitFor(() =>
        expect(queryClient.getQueryState(queryKeys.users.detail('u-1'))?.status).toBe('error'),
      )
      expect(screen.getByRole('heading', { name: 'Formulário GAV' })).toBeInTheDocument()
      expect(screen.queryByText('Não foi possível carregar o usuário.')).toBeNull()
    })

    it('/users/:userId: sem dados, a falha mostra o erro', async () => {
      vi.mocked(getUser).mockRejectedValueOnce(new Error('offline'))
      renderWithProviders(<MainRoutes />, {
        user: paganaUser({ permissions: ['canManageUsers'] }),
        initialEntries: ['/users/u-1'],
      })
      expect(await screen.findByText('Não foi possível carregar o usuário.')).toBeInTheDocument()
    })
  })
})
