import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryRouter,
  RouterProvider,
  type InitialEntry,
  type Location,
} from 'react-router-dom'
import { LocationProbe } from './location-probe'
import { AuthContext, type AuthContextType } from '../features/auth/context/auth-context'
import type { CapabilityName, User } from '../features/auth/types/auth.types'
import { queryKeys } from '../lib/query/query-keys'
import { PERMISSION_FLAGS } from '../features/auth/permissions/permissions.catalog'
import type {
  PermissionCategory,
  RemotePermissionDefinition,
} from '../features/auth/permissions/permission-catalog'

// Cada chamada ganha um QueryClient novo, com retry e refetch desligados —
// um teste de página nunca deve bater rede nem esperar um retry de verdade.
// O relógio das queries é explícito: `staleTime: 0` (toda invalidação
// refaz a busca de uma query ativa, sem depender de quanto tempo passou) e
// `gcTime: Infinity` (nenhum timer de coleta pendente, que com timers falsos
// dispararia num avanço de relógio e mudaria o que o teste conta).
// Exportado para quem precisa semear o cache (`setQueryData`) ANTES do
// render, ou espionar o client depois — passe-o como `queryClient` para
// `renderWithProviders`.
export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 0,
        gcTime: Infinity,
        retry: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

interface RenderWithProvidersOptions {
  user?: User | null
  /**
   * Narrows the seeded catalogue (e.g. `exposesMonetaryTotals: true` for a
   * specific flag). `use-permissions-catalog.ts`'s `select: toCatalog` reads
   * this same raw array from the query cache, so seeding it here — instead
   * of mocking the hook module — keeps the test on the shape the app
   * actually produces.
   */
  permissionsCatalog?: RemotePermissionDefinition[]
  /**
   * As categorias de `GET /permissions/categories` (PP-473). Sem isto, o cache
   * fica vazio e quem agrupa mostra a lista num grupo único, sem cabeçalho —
   * o mesmo que a tela faz quando a rota falha.
   */
  permissionCategories?: PermissionCategory[]
  /**
   * Um `QueryClient` já criado pelo teste — por exemplo para semear o cache
   * antes do render, ou para inspecioná-lo depois. Sem isto, cada chamada
   * continua ganhando um `QueryClient` novo (o padrão de sempre).
   */
  queryClient?: QueryClient
  /**
   * Rota(s) inicial(is) do router de memória — necessário para páginas que
   * leem parâmetros da URL (ex.: `:userId`) ou testam navegação com
   * histórico. Sem isto, usa o padrão de sempre (`['/']`). Um único valor é
   * `initialEntries: ['/brindes/pj?page=2']`.
   */
  initialEntries?: InitialEntry[]
  /**
   * Monta sob <StrictMode> NA RAIZ (`reactStrictMode` do Testing Library),
   * como `main.tsx` faz. Um <StrictMode> aninhado dentro dos providers NÃO
   * repete efeitos (montar → desmontar → montar) aqui: conferido com um
   * efeito que registra setup/cleanup.
   */
  strictMode?: boolean
  /** Sobrescreve partes do contexto de auth (ex.: um `vi.fn` no lugar de um método). */
  auth?: Partial<AuthContextType>
}

/**
 * O valor completo do `AuthContext` usado nos testes: sessão aberta com `user`
 * (ou deslogada com `null`) e todas as ações inertes. Exportado para quem
 * monta o próprio `AuthContext.Provider` (ex.: trocar o usuário com a tela
 * aberta) sem soletrar o contrato à mão — um campo novo em `AuthContextType`
 * muda só aqui.
 */
export function testAuthValue(user: User | null): AuthContextType {
  return {
    user,
    isAuthenticated: !!user,
    isInitializing: false,
    isLoggingIn: false,
    loginError: null,
    noActiveMembership: false,
    login: async () => 'session' as const,
    pendingPasswordChange: null,
    completePasswordChange: async () => {},
    cancelPasswordChange: () => {},
    isSameAsCurrent: () => false,
    changeOwnPassword: async () => {},
    // A escrita da própria conta roda direto, com uma trava falsa, e a
    // sessão segue de pé (PP-203); um teste troca o desfecho via `auth`.
    writeOwnAccount: async (write) => ({
      sessionEnded: false,
      result: await write({
        session: { tokens: null, generation: 0, owner: null },
        save: () => {},
        clear: () => {},
      }),
    }),
    refreshProfile: async () => {},
    settleSessionAfterEmailConfirm: async () => (user ? 'alive' : 'signedOut'),
    sessionNotice: null,
    restoreFailed: false,
    retrySessionRestore: () => {},
    dismissRestoreNotice: () => {},
    logout: () => {},
  }
}

export function renderWithProviders(ui: ReactElement, options?: RenderWithProvidersOptions) {
  const user = options?.user ?? null
  const queryClient = options?.queryClient ?? createTestQueryClient()
  // Tests that do not care about catalogue contents get the complete API vocabulary;
  // individual permission tests can narrow it via `permissionsCatalog`, or
  // seed their own query before the render.
  if (options?.permissionCategories) {
    queryClient.setQueryData<PermissionCategory[]>(
      queryKeys.permissions.categories(),
      options.permissionCategories,
    )
  }
  if (options?.permissionsCatalog) {
    queryClient.setQueryData<RemotePermissionDefinition[]>(
      queryKeys.permissions.list(),
      options.permissionsCatalog,
    )
  } else if (!queryClient.getQueryData(queryKeys.permissions.list())) {
    queryClient.setQueryData<RemotePermissionDefinition[]>(
      queryKeys.permissions.list(),
      PERMISSION_FLAGS.map((name) => ({
        name,
        scope: 'gav',
        channel: 'web',
        exposesMonetaryTotals: false,
        description: '',
      })),
    )
  }

  // Data router, não `<MemoryRouter>` puro (PP-244): `useBlocker`
  // (`useLeaveGuard`) exige o contexto de um data router, e uma rota
  // wildcard dá isso sem mudar NADA de como `ui` casa suas próprias rotas —
  // uma árvore `<Routes>` que `ui` monte por dentro (ex.: `VoucherDetails.test.tsx`)
  // continua fazendo o próprio matching contra `initialEntries`, exatamente
  // como fazia aninhada num `<MemoryRouter>`.
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <AuthContext.Provider value={{ ...testAuthValue(user), ...options?.auth }}>
            {ui}
          </AuthContext.Provider>
        ),
      },
    ],
    { initialEntries: options?.initialEntries },
  )

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
    { reactStrictMode: options?.strictMode },
  )
}

/**
 * A `LocationProbe` element to drop inside any router tree, plus a reader for
 * the last location it committed (pathname, search, hash, state). Shared by
 * the tests that need to prove a real navigation happened (PP-101, revisão #88).
 */
export function createLocationTracker() {
  let current: Location | undefined
  const onLocation = (location: Location) => {
    current = location
  }
  return {
    probe: <LocationProbe onLocation={onLocation} />,
    location: (): Location => {
      if (!current) throw new Error('LocationProbe não montou')
      return current
    },
  }
}

/** `renderWithProviders` + `location()`, the router's real committed location. */
export function renderWithLocation(ui: ReactElement, options?: RenderWithProvidersOptions) {
  const tracker = createLocationTracker()
  const result = renderWithProviders(
    <>
      {ui}
      {tracker.probe}
    </>,
    options,
  )
  return { ...result, location: tracker.location }
}

// Usuário Pagana "de fábrica" para testes de páginas gav-only: todas as
// capabilities começam false (o padrão de produção hoje), e `overrides`
// sobrescreve raso — passar `capabilities` substitui o bloco inteiro, não
// faz merge campo a campo.
export function paganaUser(overrides: Partial<User> = {}): User {
  return {
    id: 'test-user-id',
    tenant: 'test-tenant',
    establishmentId: null,
    permissions: ['canManageMasterData'],
    pagana: true,
    capabilities: {
      coupleWriteThrough: false,
    },
    // PP-248: a validação de e-mail ligada no ambiente, como em produção depois
    // do rollout — o teste da chave desligada sobrescreve.
    emailVerificationEnabled: true,
    ...overrides,
  }
}

// Monta um bloco de capabilities completo com as informadas em `true` — evita
// que cada teste precise soletrar as chaves toda vez.
export function withCapabilities(...names: CapabilityName[]): NonNullable<User['capabilities']> {
  return {
    coupleWriteThrough: names.includes('coupleWriteThrough'),
  }
}
