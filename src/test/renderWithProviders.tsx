import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../features/auth/context/auth-context'
import type { CapabilityName, User } from '../features/auth/types/auth.types'
import { queryKeys } from '../lib/query/query-keys'
import {
  PERMISSION_CATALOG,
  type PermissionFlag,
} from '../features/auth/permissions/permissions.catalog'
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
}

export function renderWithProviders(ui: ReactElement, options?: RenderWithProvidersOptions) {
  const user = options?.user ?? null
  const queryClient = createTestQueryClient()
  // Tests that do not care about channel policy get a complete web catalogue;
  // individual permission tests can replace this query with a narrower fixture.
  queryClient.setQueryData<RemotePermissionDefinition[]>(
    queryKeys.permissions.list(),
    (Object.keys(PERMISSION_CATALOG) as PermissionFlag[]).map((name) => ({
      name,
      label: name,
      scope: PERMISSION_CATALOG[name].scope,
      channel: 'both',
      exposesMonetaryTotals: PERMISSION_CATALOG[name].exposesMonetaryTotals,
      description: '',
    })),
  )

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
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
