import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../features/auth/context/auth-context'
import type { CapabilityName, User } from '../features/auth/types/auth.types'

// Cada chamada ganha um QueryClient novo, com retry e refetch desligados —
// um teste de página nunca deve bater rede nem esperar um retry de verdade.
// O relógio das queries é explícito: `staleTime: 0` (toda invalidação
// refaz a busca de uma query ativa, sem depender de quanto tempo passou) e
// `gcTime: Infinity` (nenhum timer de coleta pendente, que com timers falsos
// dispararia num avanço de relógio e mudaria o que o teste conta).
function createTestQueryClient() {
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
  /** Entradas do MemoryRouter — para páginas que leem parâmetros de rota. */
  initialEntries?: string[]
  /**
   * Monta sob <StrictMode> NA RAIZ (`reactStrictMode` do Testing Library),
   * como `main.tsx` faz. Um <StrictMode> aninhado dentro dos providers NÃO
   * repete efeitos (montar → desmontar → montar) aqui: conferido com um
   * efeito que registra setup/cleanup.
   */
  strictMode?: boolean
}

export function renderWithProviders(ui: ReactElement, options?: RenderWithProvidersOptions) {
  const user = options?.user ?? null
  const queryClient = createTestQueryClient()

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={options?.initialEntries}>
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
    { reactStrictMode: options?.strictMode },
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
