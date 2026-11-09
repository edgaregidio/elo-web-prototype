import { useState, type ReactNode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, type Location } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from './routes'
import { apiRequest } from './lib/api/api-client'
import { ApiError } from './lib/api/api-error'
import { createLocationTracker } from './test/renderWithProviders'
import { getUser } from './features/users/api/users-api'
import type { User as ApiUser } from './features/users/types/user.types'
import { notify } from './components/@core/CustomToast'
import { NAV_ITEMS, visibleNav } from './components/@core/nav-items'
import { ROUTE_PERMISSIONS } from './features/auth/permissions/route-permissions'
import type { usePermission } from './features/auth/hooks/use-permission'
import { AuthContext } from './features/auth/context/auth-context'
import type { User } from './features/auth/types/auth.types'
import type { Establishment } from './features/establishments/types/establishment.types'
import {
  PERMISSION_FLAGS,
  type PermissionFlag,
} from './features/auth/permissions/permissions.catalog'
import {
  canUseRequirement,
  type PermissionRequirement,
  type RemotePermissionDefinition,
} from './features/auth/permissions/permission-requirement'

// Nenhuma página bate rede: toda chamada fica pendente para sempre, e as
// páginas mostram o cabeçalho enquanto carregam.
vi.mock('./lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn(() => new Promise(() => {})) }
})

// `VITE_PARTNER_WEB` (PP-526): lida a cada render, então cada teste liga ou
// desliga a área do parceiro mexendo em `envState`.
const envState = vi.hoisted(() => ({ partnerWeb: false }))
vi.mock('../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/env')>()
  return {
    env: {
      ...actual.env,
      get partnerWeb() {
        return envState.partnerWeb
      },
    },
  }
})

vi.mock('./components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('./features/users/api/users-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./features/users/api/users-api')>()),
  getUser: vi.fn(),
}))

const ALL_FLAGS: PermissionFlag[] = [...PERMISSION_FLAGS]

const permState: {
  flags: PermissionFlag[]
  pagana: boolean
  isCentral: boolean
  catalogLoading: boolean
  catalogError: boolean
  retry: () => void
} = {
  flags: ALL_FLAGS,
  pagana: true,
  isCentral: true,
  catalogLoading: false,
  catalogError: false,
  retry: vi.fn(),
}

const CATALOG = new Map<PermissionFlag, RemotePermissionDefinition>(
  PERMISSION_FLAGS.map((name) => [
    name,
    { name, scope: 'gav', channel: 'web', exposesMonetaryTotals: false, description: '' },
  ]),
)

vi.mock('./features/auth/hooks/use-permission', () => ({
  usePermission: (): ReturnType<typeof usePermission> => {
    const user = { permissions: permState.flags, pagana: permState.pagana }
    return {
      // Uma conta central (sem estabelecimento), como a do `TEST_USER`: o
      // Início decide o bloco Operacional pela conta (`canIssueDirectly`).
      user: { id: 'u-test', tenant: 'gav', establishmentId: null, ...user },
      isPagana: permState.pagana,
      isCentral: permState.isCentral,
      permissions: permState.flags,
      hasPermission: (flag: PermissionFlag) => permState.flags.includes(flag),
      hasAnyPermission: (flags: PermissionFlag[]) => flags.some((f) => permState.flags.includes(f)),
      hasAllPermissions: (flags: PermissionFlag[]) =>
        flags.every((f) => permState.flags.includes(f)),
      hasCapability: () => false,
      can: (requirement: PermissionRequirement) =>
        !permState.catalogLoading && canUseRequirement(requirement, user, CATALOG),
      canViewMonetaryTotals: false,
      isPermissionsCatalogLoading: permState.catalogLoading,
      hasPermissionsCatalogError: permState.catalogError,
      retryPermissionsCatalog: permState.retry,
    }
  },
}))

const TEST_USER: User = {
  id: 'u-test',
  tenant: 'gav',
  establishmentId: null,
  permissions: ALL_FLAGS,
  pagana: true,
}

/** Auth de mentira com estado: `login` autentica de verdade para as rotas. */
function FakeAuthProvider({
  initialUser,
  noActiveMembership = false,
  children,
}: {
  initialUser: User | null
  noActiveMembership?: boolean
  children: ReactNode
}) {
  const [user, setUser] = useState<User | null>(initialUser)
  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isInitializing: false,
        isLoggingIn: false,
        loginError: null,
        noActiveMembership,
        login: async () => {
          setUser(TEST_USER)
          return 'session' as const
        },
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
        logout: () => setUser(null),
        refreshProfile: async () => {},
        settleSessionAfterEmailConfirm: async () =>
          user ? ('alive' as const) : ('signedOut' as const),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

function renderAt(
  path: string | { pathname: string; state?: unknown },
  {
    authenticated = true,
    noActiveMembership = false,
    user = TEST_USER,
  }: { authenticated?: boolean; noActiveMembership?: boolean; user?: User } = {},
) {
  const tracker = createLocationTracker()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  // Data router, não `<MemoryRouter>` puro (PP-244): `useBlocker`
  // (`useLeaveGuard`, usado por `UserCreatePage`/`UserPasswordActions`) exige
  // o contexto de um data router. Criado UMA vez fora de `tree()`: recriar a
  // cada `refresh()` perderia a navegação já feita (ex.: depois do login).
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <FakeAuthProvider
            initialUser={authenticated ? user : null}
            noActiveMembership={noActiveMembership}
          >
            <MainRoutes />
            {tracker.probe}
          </FakeAuthProvider>
        ),
      },
    ],
    { initialEntries: [path] },
  )
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  const result = render(tree())
  return {
    ...result,
    // `RouterProvider` com o MESMO `router` não re-renderiza os componentes
    // da rota sozinho — só reage à navegação do próprio router. Navegar de
    // volta para a localização ATUAL (lida de `router.state`, não um `.`
    // relativo — que aqui resolveria para a raiz da rota wildcard) força
    // esse ciclo sem perder a navegação já feita (ex.: depois do login).
    refresh: () => {
      const { pathname, search, hash, state } = router.state.location
      act(() => {
        void router.navigate(`${pathname}${search}${hash}`, { replace: true, state })
      })
    },
    location: tracker.location,
    router,
  }
}

async function entrar() {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('E-mail'), 'gav.central@example.com')
  await user.type(screen.getByLabelText('Senha'), '12345678')
  await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
}

function mockUser(overrides: Partial<ApiUser> = {}): ApiUser {
  return {
    id: 'u1',
    login: 'u1@example.com',
    name: 'Usuário Teste',
    email: 'u1@example.com',
    active: true,
    establishment: null,
    establishmentId: null,
    ...overrides,
  } as ApiUser
}

afterEach(() => {
  permState.flags = ALL_FLAGS
  permState.pagana = true
  permState.catalogLoading = false
  permState.catalogError = false
  permState.isCentral = true
  envState.partnerWeb = false
  vi.mocked(getUser).mockReset()
  vi.clearAllMocks()
})

describe('rotas em pt-BR (PP-98)', () => {
  it.each([
    // PP-106: o Dashboard saiu; o resumo do mês mora no Início.
    ['/dashboard', '/'],
    ['/partners', '/parceiros'],
    ['/partners/abc', '/parceiros/abc'],
    // "Benefícios" saiu do menu e da rota (PP-101, decisão do dono do
    // produto): tanto o caminho antigo em inglês quanto o novo em pt-BR
    // caem na lista de parceiros.
    ['/benefits', '/parceiros'],
    ['/parceiros/beneficios', '/parceiros'],
    ['/beneficiaries', '/brindes/pj'],
    ['/verification', '/consultar'],
    ['/users', '/usuarios'],
    ['/users/u1/edit', '/usuarios/u1'],
    ['/create', '/usuarios/novo'],
    ['/createuser', '/usuarios/novo'],
  ])('%s redireciona para %s', async (from, to) => {
    const { location } = renderAt(from)
    await waitFor(() => expect(location().pathname).toBe(to))
  })

  it('preserva a query', async () => {
    const { location } = renderAt('/partners?q=x&page=2')
    await waitFor(() =>
      expect(location().pathname + location().search).toBe('/parceiros?q=x&page=2'),
    )
  })

  it('preserva a query e o hash num redirect com parâmetro', async () => {
    const { location } = renderAt('/users/u1/edit?aba=perfil#dados')
    await waitFor(() =>
      expect(location().pathname + location().search + location().hash).toBe(
        '/usuarios/u1?aba=perfil#dados',
      ),
    )
  })

  it.each(['/benefits', '/parceiros/beneficios'])(
    '%s redireciona para /parceiros SEM a query antiga (PP-101, revisão #88): são entidades diferentes, e os filtros de Benefícios colidem com os de Parceiros',
    async (from) => {
      const { location } = renderAt(`${from}?segment=ALIMENTACAO&q=pizza&page=3`)
      await waitFor(() => expect(location().pathname).toBe('/parceiros'))
      expect(location().search).toBe('')
    },
  )

  it('/ abre Início com atalhos para as páginas visíveis, sem atalho para /', async () => {
    // Sem `canManageUsers`/`canReviewStatements`/`canIssueVouchers`: nenhum
    // bloco por perfil (PP-98, Home.test.tsx) se aplica, então o Início cai
    // no placeholder de atalhos — o que este teste verifica.
    const PROFILE_BLOCK_FLAGS: PermissionFlag[] = [
      'canManageUsers',
      'canReviewStatements',
      'canIssueVouchers',
    ]
    permState.flags = ALL_FLAGS.filter((flag) => !PROFILE_BLOCK_FLAGS.includes(flag))
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    const atalhos = screen.getByRole('navigation', { name: 'Atalhos' })
    const hrefs = Array.from(atalhos.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual([
      '/vouchers',
      '/consultar',
      '/brindes/pj',
      '/brindes/casais',
      '/brindes/funcionarios',
      '/parceiros',
      '/relatorios',
      '/financeiro/detalhado',
      '/financeiro/janelas',
      '/estrutura',
      '/perfis',
      '/sync-config',
      '/sincronizacao/reenviar-tse',
      '/auditoria',
      '/excecoes',
    ])
  })

  it('/ com canManageUsers e canIssueVouchers mostra os blocos Administrativo e Operacional, não os atalhos (PP-98)', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Administrativo' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Operacional' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Atalhos' })).not.toBeInTheDocument()
  })

  it('Início só mostra atalhos das páginas que a conta pode abrir', async () => {
    permState.flags = ['canReadQrCodeAndCode']
    permState.pagana = false
    renderAt('/')
    await screen.findByRole('heading', { level: 1, name: 'Início' })
    const atalhos = screen.getByRole('navigation', { name: 'Atalhos' })
    const hrefs = Array.from(atalhos.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/vouchers'])
  })

  it('/parceiros abre a lista de parceiros', async () => {
    renderAt('/parceiros')
    expect(await screen.findByRole('heading', { level: 1, name: 'Parceiros' })).toBeInTheDocument()
  })

  it('/consultar abre a Verificação', async () => {
    renderAt('/consultar')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Consultar voucher' }),
    ).toBeInTheDocument()
  })

  it('/relatorios abre a área de Relatórios', async () => {
    const { location } = renderAt('/relatorios')
    expect(await screen.findByRole('heading', { level: 1, name: 'Relatórios' })).toBeInTheDocument()
    expect(location().pathname).toBe('/relatorios')
  })

  it('/usuarios abre a lista de usuários', async () => {
    renderAt('/usuarios')
    expect(await screen.findByRole('heading', { level: 1, name: 'Usuários' })).toBeInTheDocument()
  })

  it('/usuarios/novo abre UserCreatePage em modo de criação', async () => {
    const { location } = renderAt('/usuarios/novo')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Novo usuário' }),
    ).toBeInTheDocument()
    expect(location().pathname).toBe('/usuarios/novo')
  })

  it('/usuarios/:id de uma conta de parceiro abre UserCreatePage em modo de edição', async () => {
    vi.mocked(getUser).mockResolvedValue(mockUser({ establishmentId: 'est-1' }))
    renderAt('/usuarios/u1')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Editar usuário' }),
    ).toBeInTheDocument()
  })

  it('/usuarios/:id de uma conta central abre GavUserPage em modo de edição', async () => {
    vi.mocked(getUser).mockResolvedValue(mockUser({ establishmentId: null }))
    renderAt('/usuarios/u1')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Editar usuário GAV' }),
    ).toBeInTheDocument()
  })

  it('rota sem permissão redireciona para /', async () => {
    permState.flags = ALL_FLAGS.filter((flag) => flag !== 'canManageUsers')
    const { location } = renderAt('/usuarios')
    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Usuários' })).not.toBeInTheDocument()
  })

  it('rota desconhecida vai para /login quando não autenticado', async () => {
    const { location } = renderAt('/nao-existe', { authenticated: false })
    await waitFor(() => expect(location().pathname).toBe('/login'))
  })
})

describe('PageHeader: trilha e título por página (PP-98)', () => {
  function trilha() {
    return screen.getByRole('navigation', { name: 'Trilha' })
  }

  it('/ mostra só "Início", atual e sem link', async () => {
    renderAt('/')
    await screen.findByRole('heading', { level: 1, name: 'Início' })
    const inicio = within(trilha()).getByText('Início')
    expect(inicio).toHaveAttribute('aria-current', 'page')
    expect(within(trilha()).queryByRole('link', { name: 'Início' })).not.toBeInTheDocument()
  })

  it('/consultar mostra Início › Vouchers › Consultar', async () => {
    renderAt('/consultar')
    await screen.findByRole('heading', { level: 1, name: 'Consultar voucher' })
    expect(within(trilha()).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha()).getByRole('link', { name: 'Vouchers' })).toHaveAttribute(
      'href',
      '/vouchers',
    )
    expect(within(trilha()).getByText('Consultar')).toHaveAttribute('aria-current', 'page')
  })

  it('/consultar com perfil parceiro (sem canReadQrCodeAndCode): "Vouchers" não é link', async () => {
    permState.flags = ['canValidateVouchers', 'canViewPartnerStatementPage']
    renderAt('/consultar')
    await screen.findByRole('heading', { level: 1, name: 'Consultar voucher' })
    expect(within(trilha()).getByText('Vouchers').tagName).toBe('SPAN')
    expect(within(trilha()).queryByRole('link', { name: 'Vouchers' })).not.toBeInTheDocument()
  })

  it('/parceiros mostra Início › Parceiros (atual, sem link)', async () => {
    renderAt('/parceiros')
    await screen.findByRole('heading', { level: 1, name: 'Parceiros' })
    expect(within(trilha()).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha()).getByText('Parceiros')).toHaveAttribute('aria-current', 'page')
    expect(within(trilha()).queryByRole('link', { name: 'Parceiros' })).not.toBeInTheDocument()
  })

  it('/relatorios mostra Início › Relatórios (atual)', async () => {
    renderAt('/relatorios')
    await screen.findByRole('heading', { level: 1, name: 'Relatórios' })
    expect(within(trilha()).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha()).getByText('Relatórios')).toHaveAttribute('aria-current', 'page')
  })

  it('/usuarios mostra Início › Administração (sem link) › Usuários', async () => {
    renderAt('/usuarios')
    await screen.findByRole('heading', { level: 1, name: 'Usuários' })
    expect(within(trilha()).getByText('Administração').tagName).toBe('SPAN')
    expect(within(trilha()).queryByRole('link', { name: 'Administração' })).not.toBeInTheDocument()
    expect(within(trilha()).getByText('Usuários')).toHaveAttribute('aria-current', 'page')
  })

  it('/usuarios/novo mostra Início › Administração › Usuários › Novo usuário', async () => {
    renderAt('/usuarios/novo')
    await screen.findByRole('heading', { level: 1, name: 'Novo usuário' })
    expect(within(trilha()).getByRole('link', { name: 'Usuários' })).toHaveAttribute(
      'href',
      '/usuarios',
    )
    expect(within(trilha()).getByText('Novo usuário')).toHaveAttribute('aria-current', 'page')
  })

  it('/usuarios/:id mostra a trilha terminando em "Editar usuário"', async () => {
    vi.mocked(getUser).mockResolvedValue(mockUser({ establishmentId: 'est-1' }))
    renderAt('/usuarios/u1')
    await screen.findByRole('heading', { level: 1, name: 'Editar usuário' })
    expect(within(trilha()).getByText('Editar usuário')).toHaveAttribute('aria-current', 'page')
  })
})

describe('login volta para a página pedida (PP-98)', () => {
  it('não autenticado em /parceiros → /login e, após login, volta para /parceiros', async () => {
    const { location } = renderAt('/parceiros?q=x', { authenticated: false })
    await waitFor(() => expect(location().pathname).toBe('/login'))
    expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/parceiros')

    await entrar()

    await waitFor(() => expect(location().pathname + location().search).toBe('/parceiros?q=x'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Parceiros' })).toBeInTheDocument()
  })

  it('login sem from vai para /', async () => {
    const { location } = renderAt('/login', { authenticated: false })

    await entrar()

    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
  })

  it('from=/login é ignorado', async () => {
    const { location } = renderAt(
      { pathname: '/login', state: { from: { pathname: '/login', search: '', hash: '' } } },
      { authenticated: false },
    )

    await entrar()

    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
  })

  it('from=// (caminho que não é interno) é ignorado: login vai para / sem erro', async () => {
    const { location } = renderAt(
      { pathname: '/login', state: { from: { pathname: '//', search: '', hash: '' } } },
      { authenticated: false },
    )

    await entrar()

    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
    expect(notify.success).toHaveBeenCalled()
  })

  it('from que exige permissão que a conta não tem termina em / (sem loop)', async () => {
    permState.flags = ALL_FLAGS.filter((flag) => flag !== 'canManageUsers')
    const { location } = renderAt('/usuarios', { authenticated: false })
    await waitFor(() => expect(location().pathname).toBe('/login'))
    expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/usuarios')

    await entrar()

    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Usuários' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    // Estável: continua em / depois de mais um ciclo de renderização.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(location().pathname).toBe('/')
  })

  it('já autenticado em /login vai para o from', async () => {
    const { location } = renderAt({
      pathname: '/login',
      state: { from: { pathname: '/relatorios', search: '?de=2026-01', hash: '' } },
    })
    await waitFor(() =>
      expect(location().pathname + location().search).toBe('/relatorios?de=2026-01'),
    )
  })

  it('sessão sem vínculo em /login sai do login para a tela "Conta sem vínculo"', async () => {
    // Sem vínculo o catálogo nunca chega (403): o login não pode esperar por ele.
    permState.catalogLoading = true
    const { location } = renderAt('/login', { noActiveMembership: true })
    expect(await screen.findByText('Conta sem vínculo')).toBeInTheDocument()
    expect(location().pathname).toBe('/')
    expect(screen.queryByText('Carregando permissões')).not.toBeInTheDocument()
  })

  it('erro no catálogo mostra "Tentar novamente" e "Sair"', async () => {
    permState.catalogError = true
    const { location } = renderAt('/parceiros')
    expect(await screen.findByText('Não foi possível carregar suas permissões')).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(permState.retry).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await waitFor(() => expect(location().pathname).toBe('/login'))
  })

  it('com o catálogo de permissões carregando, a página pedida espera o catálogo', async () => {
    permState.catalogLoading = true
    const { location, refresh } = renderAt('/parceiros', { authenticated: false })
    await waitFor(() => expect(location().pathname).toBe('/login'))

    await entrar()

    expect(await screen.findByText('Carregando permissões')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Parceiros' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Início' })).not.toBeInTheDocument()

    permState.catalogLoading = false
    refresh()

    expect(await screen.findByRole('heading', { level: 1, name: 'Parceiros' })).toBeInTheDocument()
    expect(location().pathname).toBe('/parceiros')
  })
})

describe('solicitações, GAV e extrato detalhado (PP-19)', () => {
  it('/solicitacoes abre para quem gerencia usuários', async () => {
    permState.flags = ['canManageUsers']
    renderAt('/solicitacoes')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Solicitações de permissão' }),
    ).toBeInTheDocument()
  })

  it('/solicitacoes redireciona para / sem canManageUsers', async () => {
    permState.flags = ['canManageMasterData']
    const { location } = renderAt('/solicitacoes')
    await waitFor(() => expect(location().pathname).toBe('/'))
  })

  it('/usuarios/gav/novo pede canManageMasterData além de canManageUsers, como o botão que leva a ela', async () => {
    permState.flags = ['canManageUsers']
    const { location } = renderAt('/usuarios/gav/novo')
    await waitFor(() => expect(location().pathname).toBe('/'))
  })

  it('/usuarios/gav/novo abre para quem também gerencia cadastros', async () => {
    permState.flags = ['canManageUsers', 'canManageMasterData']
    renderAt('/usuarios/gav/novo')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Novo usuário GAV' }),
    ).toBeInTheDocument()
  })

  it('/financeiro/detalhado abre só com canViewDetailedStatement', async () => {
    permState.flags = ['canViewDetailedStatement']
    renderAt('/financeiro/detalhado')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Extrato Detalhado' }),
    ).toBeInTheDocument()
  })

  it('/financeiro/detalhado redireciona para / com só canReviewStatements (flag monetária ampla não basta)', async () => {
    permState.flags = ['canReviewStatements']
    const { location } = renderAt('/financeiro/detalhado')
    await waitFor(() => expect(location().pathname).toBe('/'))
  })
})

describe('menu e guardas de rota concordam por perfil (PP-98)', () => {
  // Mesmos perfis de nav-items.test.ts; "Pagana" cobre a conta central com
  // todos os flags (ALL_FLAGS, o padrão deste arquivo).
  const PROFILES: Record<string, PermissionFlag[]> = {
    Administrativo: [
      'canManageUsers',
      'canManageMasterData',
      'canViewMonthlyHistory',
      'canReadQrCodeAndCode',
      'canIssueVouchers',
    ],
    Financeiro: ['canReviewStatements', 'canViewMonthlyHistory'],
    Operacional: ['canReadQrCodeAndCode', 'canIssueVouchers', 'canValidateVouchers'],
    parceiro: ['canValidateVouchers', 'canViewPartnerStatementPage'],
    Pagana: ALL_FLAGS,
  }

  const allNavLeaves = () =>
    NAV_ITEMS.flatMap((entry) => (entry.kind === 'leaf' ? [entry] : entry.children))

  for (const [profileName, flags] of Object.entries(PROFILES)) {
    // Só "parceiro" representa uma conta de estabelecimento neste fixture.
    const isCentral = profileName !== 'parceiro'
    const canFn = (requirement: PermissionRequirement) =>
      canUseRequirement(requirement, { permissions: flags, pagana: true }, CATALOG)
    const visibleTo = new Set(
      visibleNav(canFn, isCentral).flatMap((entry) =>
        entry.kind === 'leaf' ? [entry.to] : entry.children.map((child) => child.to),
      ),
    )

    for (const leaf of allNavLeaves()) {
      const isVisible = visibleTo.has(leaf.to)
      it(`${profileName}: ${leaf.to} ${isVisible ? 'renderiza a página' : 'redireciona para /'}`, async () => {
        permState.flags = flags
        permState.isCentral = isCentral
        const { location } = renderAt(leaf.to)
        if (isVisible) {
          await waitFor(() => expect(location().pathname).toBe(leaf.to))
        } else {
          await waitFor(() => expect(location().pathname).toBe('/'))
        }
      })
    }
  }
})

describe('/parceiros/:partnerId segue PARTNERS_READ, independente de /parceiros (PP-101 review, I5)', () => {
  // canReviewStatements basta para PARTNERS_READ (o detalhe do parceiro), e
  // não é canManageMasterData (a lista, PP-101) — o extrato de um parceiro
  // continua acessível a essa conta mesmo sem a lista.
  it('com canReviewStatements: /parceiros/abc renderiza normalmente, /parceiros redireciona para /', async () => {
    permState.flags = ['canReviewStatements']

    const detail = renderAt('/parceiros/abc')
    await waitFor(() => expect(detail.location().pathname).toBe('/parceiros/abc'))

    const list = renderAt('/parceiros')
    await waitFor(() => expect(list.location().pathname).toBe('/'))
  })

  // PP-101, revisão #88, achado 1 do round 2: `canViewPartnerStatementPage`
  // SAIU de PARTNERS_READ — não está no allow-list que `GET
  // /establishments/:id` aceita no backend (nav-items.ts), então deixá-lo
  // aqui só deixava uma conta PARTNER_ADMIN entrar na rota e cair num 403.
  it('com canViewPartnerStatementPage (e nenhum outro flag): /parceiros/abc redireciona para /', async () => {
    permState.flags = ['canViewPartnerStatementPage']

    const detail = renderAt('/parceiros/abc')
    await waitFor(() => expect(detail.location().pathname).toBe('/'))
  })
})

describe('/parceiros/:partnerId tem uma rota por aba (PP-102)', () => {
  afterEach(() => {
    // Volta ao padrão do arquivo: toda chamada fica pendente.
    vi.mocked(apiRequest).mockImplementation(() => new Promise(() => {}))
  })

  // A API fica pendente: a PartnerPage mostra o cabeçalho provisório, o que
  // prova que a URL caiu nela (e não no `*` → /login).
  it.each([
    '/parceiros/abc',
    '/parceiros/abc/financeiro',
    '/parceiros/abc/beneficios',
    '/parceiros/abc/usuarios',
    '/parceiros/abc/configuracoes',
  ])('%s abre a PartnerPage', async (path) => {
    const { location } = renderAt(`${path}?empresa=c1`)
    expect(await screen.findByText('Carregando parceiro...')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Parceiro' })).toBeInTheDocument()
    expect(location().pathname).toBe(path)
    expect(location().search).toBe('?empresa=c1')
  })

  it('com o parceiro carregado: /usuarios sem canManageUsers volta para a Visão geral', async () => {
    // `canViewCompanyStructure` deixa o `GET /companies` pendente: o
    // `?empresa=c1` fica na URL sem ser validado nem recusado, e o teste
    // olha só se o redirecionamento da aba o carrega.
    permState.flags = ['canReviewStatements', 'canViewCompanyStructure']
    const est: Establishment = {
      id: 'abc',
      name: 'LUGANO',
      document: '12.345.678/0001-00',
      city: 'Gramado - RS',
      segment: 'RESTAURANT',
      active: true,
      invoicePaymentTermDays: 30,
      billingCompany: null,
      statementClosingDay: null,
      statementClosingDayEffectiveFrom: null,
      nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
      companies: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    // `apiRequest<T>` é genérico: o cast fica só na fronteira do mock.
    vi.mocked(apiRequest).mockImplementation((path: string) =>
      path === '/establishments/abc' ? Promise.resolve(est as never) : new Promise(() => {}),
    )

    const { location } = renderAt('/parceiros/abc/usuarios?empresa=c1')

    await waitFor(() => expect(location().pathname).toBe('/parceiros/abc'))
    expect(location().search).toBe('?empresa=c1')
    const abas = await screen.findByRole('navigation', { name: 'Abas do parceiro' })
    expect(within(abas).queryByRole('link', { name: 'Usuários' })).toBeNull()
    expect(within(abas).getByRole('link', { name: 'Visão geral' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})

describe('área do parceiro /parceiro (PP-526)', () => {
  // Conta de estabelecimento: o token traz `establishmentId`, e `usePermission`
  // (mockado acima) responde `isCentral: false`.
  const PARTNER_USER: User = {
    id: 'u-parceiro',
    tenant: 'gav',
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'Restaurante Exemplo' },
    permissions: ['canValidateVouchers', 'canViewPartnerStatementPage'],
    pagana: false,
  }

  function asPartner() {
    permState.flags = ['canValidateVouchers', 'canViewPartnerStatementPage']
    permState.pagana = false
    permState.isCentral = false
  }

  describe('com VITE_PARTNER_WEB ligada', () => {
    beforeEach(() => {
      envState.partnerWeb = true
    })

    it('conta de parceiro em / cai em /parceiro, com o nome do estabelecimento', async () => {
      asPartner()
      const { location } = renderAt('/', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro'))
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Restaurante Exemplo' }),
      ).toBeInTheDocument()
    })

    it('sem o nome do estabelecimento (usuário só do token), o título é genérico', async () => {
      asPartner()
      renderAt('/parceiro', { user: { ...PARTNER_USER, establishment: undefined } })
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Área do parceiro' }),
      ).toBeInTheDocument()
    })

    describe('menu e restrição por permissão (PP-535)', () => {
      const OPERATOR_FLAGS: PermissionFlag[] = [
        'canValidateVouchers',
        'canReadQrCodeAndCode',
        'canRegisterManualException',
      ]
      const ADMIN_FLAGS: PermissionFlag[] = [
        ...OPERATOR_FLAGS,
        'canViewMonthlyHistory',
        'canViewPartnerStatementPage',
        'canManageUsers',
        'canAttachFilesToGav',
        'canGenerateCorporateGifts',
        'canIssueVouchers',
      ]
      const as = (flags: PermissionFlag[]) => {
        permState.flags = flags
        permState.pagana = false
        permState.isCentral = false
        return { ...PARTNER_USER, permissions: flags }
      }

      it('operador: o menu do parceiro mostra só validar, consultar e hoje', async () => {
        renderAt('/parceiro', { user: as(OPERATOR_FLAGS) })
        const nav = await screen.findByRole('navigation', { name: 'Menu do parceiro' })
        expect(
          within(nav)
            .getAllByRole('link')
            .map((l) => l.textContent),
        ).toEqual([
          'Início',
          'Validar voucher',
          'Validar em lote',
          'Consultar voucher',
          'Validados hoje',
          'Notificações',
          'Meu painel',
        ])
      })

      it('administrador: o menu mostra todos os itens', async () => {
        renderAt('/parceiro', { user: as(ADMIN_FLAGS) })
        const nav = await screen.findByRole('navigation', { name: 'Menu do parceiro' })
        expect(within(nav).getAllByRole('link')).toHaveLength(9)
      })

      it.each(['/parceiro/extratos', '/parceiro/extratos/s1', '/parceiro/equipe'])(
        'operador digitando %s vê o RestrictedCard, sem redirecionar',
        async (path) => {
          const { location } = renderAt(path, { user: as(OPERATOR_FLAGS) })
          expect(
            await screen.findByRole('heading', {
              name: 'Disponível para o administrador do estabelecimento',
            }),
          ).toBeInTheDocument()
          expect(location().pathname).toBe(path)
        },
      )

      it('sem canValidateVouchers, digitar /parceiro/validar vê o RestrictedCard, sem redirecionar', async () => {
        const { location } = renderAt('/parceiro/validar', {
          user: as(['canReadQrCodeAndCode']),
        })
        expect(
          await screen.findByRole('heading', {
            name: 'Disponível para o administrador do estabelecimento',
          }),
        ).toBeInTheDocument()
        expect(screen.getByText(/validação de vouchers não está liberada/i)).toBeInTheDocument()
        expect(location().pathname).toBe('/parceiro/validar')
      })

      it('com a flag, a rota abre o placeholder, não o cartão', async () => {
        renderAt('/parceiro/extratos', { user: as(ADMIN_FLAGS) })
        expect(
          await screen.findByRole('heading', { level: 1, name: 'Extratos' }),
        ).toBeInTheDocument()
        expect(screen.queryByText('Disponível para o administrador do estabelecimento')).toBeNull()
      })

      it.each([[OPERATOR_FLAGS], [ADMIN_FLAGS], [[] as PermissionFlag[]]])(
        'PP-626: /notificacoes abre a caixa com o menu do parceiro, sem RestrictedCard (flags: %j)',
        async (flags) => {
          const { location } = renderAt('/notificacoes', { user: as(flags) })
          const nav = await screen.findByRole('navigation', { name: 'Menu do parceiro' })
          expect(within(nav).getByRole('link', { name: 'Notificações' })).toHaveAttribute(
            'aria-current',
            'page',
          )
          expect(location().pathname).toBe('/notificacoes')
          expect(screen.queryByText('Disponível para o administrador do estabelecimento')).toBeNull()
        },
      )

      it('conta central não vê o menu do parceiro', async () => {
        permState.flags = ALL_FLAGS
        permState.pagana = true
        permState.isCentral = true
        renderAt('/', { user: TEST_USER })
        await screen.findByRole('navigation', { name: 'Menu principal' })
        expect(screen.queryByRole('navigation', { name: 'Menu do parceiro' })).toBeNull()
      })
    })

    it.each(['/consultar', '/relatorios', '/usuarios', '/parceiros', '/dashboard'])(
      'conta de parceiro em %s (rota da central) vai para /parceiro',
      async (from) => {
        asPartner()
        const { location } = renderAt(from, { user: PARTNER_USER })
        await waitFor(() => expect(location().pathname).toBe('/parceiro'))
      },
    )

    it.each(['1b21ea17-a335-4a32-81ba-de1d01813f43', '4ER4LQ'])(
      'conta de parceiro em /vouchers/%s vai para o detalhe na área do parceiro (PP-828)',
      async (idOrCode) => {
        asPartner()
        const { location } = renderAt(`/vouchers/${idOrCode}`, { user: PARTNER_USER })
        await waitFor(() => expect(location().pathname).toBe(`/parceiro/vouchers/${idOrCode}`))
      },
    )

    it('o redirecionamento do detalhe preserva a query e o hash do endereço (PP-828)', async () => {
      asPartner()
      permState.flags = [...permState.flags, 'canReadQrCodeAndCode']
      const { location } = renderAt('/vouchers/4ER4LQ?origem=notificacao#linha-do-tempo', {
        user: PARTNER_USER,
      })
      await waitFor(() =>
        expect(location().pathname + location().search + location().hash).toBe(
          '/parceiro/vouchers/4ER4LQ?origem=notificacao#linha-do-tempo',
        ),
      )
    })

    it('sem canReadQrCodeAndCode, o detalhe do parceiro mostra o cartão restrito, sem voltar ao início (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers/4ER4LQ', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro/vouchers/4ER4LQ'))
      expect(
        await screen.findByRole('heading', {
          name: 'Disponível para o administrador do estabelecimento',
        }),
      ).toBeInTheDocument()
      expect(screen.getByText(/consulta de vouchers não está liberada/i)).toBeInTheDocument()
    })

    it('com canReadQrCodeAndCode, o endereço central chega ao detalhe e pede o voucher à API (PP-828)', async () => {
      asPartner()
      permState.flags = [...permState.flags, 'canReadQrCodeAndCode']
      vi.mocked(apiRequest).mockClear()
      const { location } = renderAt('/vouchers/4ER4LQ', { user: PARTNER_USER })
      await waitFor(() =>
        expect(apiRequest).toHaveBeenCalledWith(
          '/vouchers/4ER4LQ',
          expect.objectContaining({ op: 'voucher.get' }),
        ),
      )
      expect(location().pathname).toBe('/parceiro/vouchers/4ER4LQ')
      expect(
        screen.queryByRole('heading', {
          name: 'Disponível para o administrador do estabelecimento',
        }),
      ).toBeNull()
    })

    it('voucher fora do escopo, pelo endereço central, mostra a mensagem do parceiro (PP-828)', async () => {
      asPartner()
      permState.flags = [...permState.flags, 'canReadQrCodeAndCode']
      vi.mocked(apiRequest).mockImplementation((path: string) =>
        path === '/vouchers/FORA01'
          ? Promise.reject(new ApiError({ message: 'x', status: 404 }))
          : new Promise(() => {}),
      )
      try {
        const { location } = renderAt('/vouchers/FORA01', { user: PARTNER_USER })
        expect(await screen.findByText('Não encontramos nenhum brinde.')).toBeInTheDocument()
        expect(location().pathname).toBe('/parceiro/vouchers/FORA01')
      } finally {
        // Volta ao padrão do arquivo: toda chamada fica pendente.
        vi.mocked(apiRequest).mockImplementation(() => new Promise(() => {}))
      }
    })

    it('um segmento já codificado não é codificado de novo no redirecionamento (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers/4ER4LQ%20', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro/vouchers/4ER4LQ%20'))
    })

    it('a barra final no endereço também chega ao detalhe do parceiro (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers/4ER4LQ/', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toMatch(/^\/parceiro\/vouchers\/4ER4LQ\/?$/))
    })

    it('o redirecionamento substitui a entrada do histórico: voltar não prende no detalhe (PP-828)', async () => {
      asPartner()
      permState.flags = [...permState.flags, 'canReadQrCodeAndCode']
      const { location, router } = renderAt('/notificacoes', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/notificacoes'))
      act(() => {
        void router.navigate('/vouchers/4ER4LQ')
      })
      await waitFor(() => expect(location().pathname).toBe('/parceiro/vouchers/4ER4LQ'))
      act(() => {
        void router.navigate(-1)
      })
      await waitFor(() => expect(location().pathname).toBe('/notificacoes'))
    })

    it('um subcaminho do voucher, que não é rota do painel, termina em /parceiro (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers/4ER4LQ/extra', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro'))
    })

    it('conta de parceiro na lista /vouchers continua indo para /parceiro (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro'))
    })

    it('conta central segue abrindo /vouchers/:idOrCode no painel central (PP-828)', async () => {
      permState.flags = ALL_FLAGS
      permState.pagana = true
      permState.isCentral = true
      const { location } = renderAt('/vouchers/4ER4LQ', { user: TEST_USER })
      await screen.findByRole('navigation', { name: 'Menu principal' })
      expect(location().pathname).toBe('/vouchers/4ER4LQ')
    })

    it('subcaminho desconhecido de /parceiro volta para /parceiro', async () => {
      asPartner()
      const { location } = renderAt('/parceiro/nao-existe', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/parceiro'))
    })

    it.each([
      ['/meu-painel/dados', 'account-phone-title'],
      ['/meu-painel/avatar', 'account-avatar-title'],
      ['/meu-painel/aparencia', 'account-appearance-title'],
    ])(
      '%s abre a seção do painel para a conta de parceiro (PP-747/PP-736/PP-749)',
      async (path, titleId) => {
        asPartner()
        const { location } = renderAt(path, { user: PARTNER_USER })
        await waitFor(() => expect(document.getElementById(titleId)).not.toBeNull())
        expect(location().pathname).toBe(path)
      },
    )

    it('/conta segue acessível à conta de parceiro (redireciona para a Segurança, PP-258)', async () => {
      asPartner()
      const { location } = renderAt('/conta', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/meu-painel/seguranca'))
    })

    it('conta central em / continua na Início', async () => {
      const { location } = renderAt('/')
      expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      expect(location().pathname).toBe('/')
    })

    it.each(['/parceiro', '/parceiro/qualquer'])(
      'conta central digitando %s volta para /',
      async (from) => {
        const { location } = renderAt(from)
        await waitFor(() => expect(location().pathname).toBe('/'))
        expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      },
    )

    it('conta central segue abrindo as rotas da central', async () => {
      const { location } = renderAt('/relatorios')
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Relatórios' }),
      ).toBeInTheDocument()
      expect(location().pathname).toBe('/relatorios')
    })

    it('sem sessão em /parceiro/x → /login guardando o from', async () => {
      const { location } = renderAt('/parceiro/x?aba=1', { authenticated: false })
      await waitFor(() => expect(location().pathname).toBe('/login'))
      const from = (location().state as { from?: Location } | null)?.from
      expect(from?.pathname).toBe('/parceiro/x')
      expect(from?.search).toBe('?aba=1')
    })

    it('sem sessão em /parceiro → /login e, após login, volta para /parceiro', async () => {
      asPartner()
      const { location } = renderAt('/parceiro?aba=1', { authenticated: false })
      await waitFor(() => expect(location().pathname).toBe('/login'))
      expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/parceiro')

      await entrar()

      await waitFor(() => expect(location().pathname + location().search).toBe('/parceiro?aba=1'))
    })

    it('sem sessão em /vouchers/:idOrCode → /login e, após login, o parceiro chega ao detalhe dele (PP-828)', async () => {
      asPartner()
      const { location } = renderAt('/vouchers/4ER4LQ?origem=link', { authenticated: false })
      await waitFor(() => expect(location().pathname).toBe('/login'))
      expect((location().state as { from?: Location } | null)?.from?.pathname).toBe(
        '/vouchers/4ER4LQ',
      )

      await entrar()

      await waitFor(() =>
        expect(location().pathname + location().search).toBe(
          '/parceiro/vouchers/4ER4LQ?origem=link',
        ),
      )
    })
  })

  describe('com VITE_PARTNER_WEB desligada (padrão)', () => {
    it('(PP-535) sem a flag o menu da central segue, sem menu do parceiro', async () => {
      asPartner()
      renderAt('/consultar', { user: PARTNER_USER })
      await screen.findByRole('navigation', { name: 'Menu principal' })
      expect(screen.queryByRole('navigation', { name: 'Menu do parceiro' })).toBeNull()
    })

    it('(PP-828) sem a flag, a conta de parceiro segue em /vouchers/:idOrCode no painel', async () => {
      asPartner()
      permState.flags = [...permState.flags, 'canReadQrCodeAndCode']
      const { location } = renderAt('/vouchers/4ER4LQ', { user: PARTNER_USER })
      await screen.findByRole('navigation', { name: 'Menu principal' })
      expect(location().pathname).toBe('/vouchers/4ER4LQ')
    })

    it('/parceiro não existe: a conta de parceiro cai em /', async () => {
      asPartner()
      const { location } = renderAt('/parceiro', { user: PARTNER_USER })
      await waitFor(() => expect(location().pathname).toBe('/'))
      expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    })

    it('conta de parceiro segue abrindo a Início e as rotas da central que a permissão libera', async () => {
      asPartner()
      const { location } = renderAt('/consultar', { user: PARTNER_USER })
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Consultar voucher' }),
      ).toBeInTheDocument()
      expect(location().pathname).toBe('/consultar')
    })

    it('conta de parceiro em / fica na Início', async () => {
      asPartner()
      const { location } = renderAt('/', { user: PARTNER_USER })
      expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      expect(location().pathname).toBe('/')
    })
  })
})

describe('referência quantitativa — sem tela própria (PP-95)', () => {
  it('nenhuma rota nem item de menu é dedicado a quantitativos', () => {
    for (const route of ROUTE_PERMISSIONS) {
      expect(route.path).not.toMatch(/quantitativ/i)
      expect(route.menu?.label ?? '').not.toMatch(/quantitativ/i)
    }
  })

  it('o menu inteiro (NAV_ITEMS) não tem entrada de quantitativos', () => {
    const entries = NAV_ITEMS.flatMap((entry) =>
      entry.kind === 'leaf' ? [entry] : [entry, ...entry.children],
    )
    // O menu está de fato na lista: a ausência abaixo não é de uma lista vazia.
    expect(entries.map((entry) => entry.label)).toContain('Vouchers')
    for (const entry of entries) {
      expect(entry.label).not.toMatch(/quantitativ/i)
      if ('to' in entry) expect(entry.to).not.toMatch(/quantitativ/i)
    }
  })
})
