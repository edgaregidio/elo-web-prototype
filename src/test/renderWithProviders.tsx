import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, type Location } from 'react-router-dom'
import { LocationProbe } from './location-probe'
import { AuthContext } from '../features/auth/context/auth-context'
import type { CapabilityName, User } from '../features/auth/types/auth.types'
import { queryKeys } from '../lib/query/query-keys'
import { PERMISSION_FLAGS } from '../features/auth/permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../features/auth/permissions/permission-requirement'

// Cada chamada ganha um QueryClient novo, com retry e refetch desligados —
// um teste de página nunca deve bater rede nem esperar um retry de verdade.
function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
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
  route?: string
  /**
   * Narrows the seeded catalogue (e.g. `exposesMonetaryTotals: true` for a
   * specific flag). `use-permissions-catalog.ts`'s `select: toCatalog` reads
   * this same raw array from the query cache, so seeding it here — instead
   * of mocking the hook module — keeps the test on the shape the app
   * actually produces.
   */
  permissionsCatalog?: RemotePermissionDefinition[]
}

export function renderWithProviders(ui: ReactElement, options?: RenderWithProvidersOptions) {
  const user = options?.user ?? null
  const queryClient = createTestQueryClient()
  // Tests that do not care about catalogue contents get the complete API vocabulary;
  // individual permission tests can narrow it via `permissionsCatalog`.
  queryClient.setQueryData<RemotePermissionDefinition[]>(
    queryKeys.permissions.list(),
    options?.permissionsCatalog ??
      PERMISSION_FLAGS.map((name) => ({
        name,
        scope: 'gav',
        exposesMonetaryTotals: false,
        description: '',
      })),
  )

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[options?.route ?? '/']}>
        <AuthContext.Provider
          value={{
            user,
            isAuthenticated: !!user,
            isInitializing: false,
            isLoggingIn: false,
            loginError: null,
            noActiveMembership: false,
            login: async () => {},
            logout: () => {},
          }}
        >
          {ui}
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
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
      establishmentWrites: false,
      benefitWrites: false,
      beneficiaryWrites: false,
      coupleWriteThrough: false,
    },
    ...overrides,
  }
}

// Monta um bloco de capabilities completo com as informadas em `true` — evita
// que cada teste precise soletrar as quatro chaves toda vez.
export function withCapabilities(...names: CapabilityName[]): NonNullable<User['capabilities']> {
  return {
    establishmentWrites: names.includes('establishmentWrites'),
    benefitWrites: names.includes('benefitWrites'),
    beneficiaryWrites: names.includes('beneficiaryWrites'),
    coupleWriteThrough: names.includes('coupleWriteThrough'),
  }
}
