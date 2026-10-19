import { useEffect } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, type Location } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from './routes'
import { apiRequest } from './lib/api/api-client'
import { AuthProvider } from './features/auth/context/AuthContext'
import { PASSWORD_MESSAGES } from './features/auth/password-rules'
import { SESSION_REFUSAL_CODES } from './features/auth/session-refusal'
import { clearTokens, saveTokens } from './features/auth/storage/token-store'
import { PERMISSION_FLAGS } from './features/auth/permissions/permissions.catalog'
import { queryKeys } from './lib/query/query-keys'
import { createLocationTracker, createTestQueryClient } from './test/renderWithProviders'
import type { RemotePermissionDefinition } from './features/auth/permissions/permission-requirement'

// Sessão revogada (PP-295) ponta a ponta nas rotas: o AuthProvider e o
// api-client são os de verdade, falando com um servidor MSW. Só as páginas
// são trocadas por marcadores — importa QUAL tela a rota monta. A tela de
// usuários dispara um pedido autenticado ao montar, que é onde o 401 chega.
vi.mock('./pages/Users', () => ({
  Users: function UsersMarker() {
    useEffect(() => {
      void apiRequest('/users').catch(() => {})
    }, [])
    return <h1>Lista de usuários</h1>
  },
}))
vi.mock('./pages/Home', () => ({ Home: () => <h1>Tela inicial</h1> }))

function jwt(permissions: string[]) {
  const payload = {
    sub: 'user-123',
    tenant: 'gav',
    establishmentId: null,
    permissions,
    tokenVersion: 0,
    iat: 1785443691,
    exp: 9999999999,
  }
  return `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.signature`
}

const WITH_USERS = jwt(['canManageUsers'])
const WITHOUT_USERS = jwt([])

let usersResponse: () => Response = () => HttpResponse.json([])
let loginToken = WITH_USERS
let mePermissions = ['canManageUsers']
const refresh = vi.fn(() => HttpResponse.json({}, { status: 500 }))

const server = setupServer(
  http.get('*/auth/me', () =>
    HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', permissions: mePermissions }),
  ),
  http.get('*/users', () => usersResponse()),
  http.post('*/auth/refresh', () => refresh()),
  http.post('*/auth/login', () =>
    HttpResponse.json({ accessToken: loginToken, refreshToken: 'r-novo' }),
  ),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  cleanup()
  server.resetHandlers()
  localStorage.clear()
  usersResponse = () => HttpResponse.json([])
  loginToken = WITH_USERS
  mePermissions = ['canManageUsers']
  refresh.mockClear()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

const revoked = () =>
  HttpResponse.json(
    {
      statusCode: 401,
      message: 'Token has been revoked',
      error: 'Unauthorized',
      code: SESSION_REFUSAL_CODES.revoked,
    },
    { status: 401 },
  )

function renderSignedInAt(path: string) {
  saveTokens({ accessToken: WITH_USERS, refreshToken: 'r-velho' })
  const queryClient = createTestQueryClient()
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
  const tracker = createLocationTracker()
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <AuthProvider>
            <MainRoutes />
            {tracker.probe}
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return tracker.location
}

async function entrar() {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('E-mail'), 'eu@gav.com.br')
  await user.type(screen.getByLabelText('Senha'), '12345678')
  await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
}

describe('sessão revogada: volta para onde estava (PP-295)', () => {
  it('sessão revogada em /usuarios: vai ao login com o aviso e, depois de entrar, volta a /usuarios', async () => {
    usersResponse = revoked
    const location = renderSignedInAt('/usuarios')

    // O 401 SESSION_REVOKED do pedido da tela leva ao login, com a tela de origem
    // guardada em `from` e o aviso próprio da revogação.
    await waitFor(() => expect(location().pathname).toBe('/login'))
    expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/usuarios')
    expect(await screen.findByText(PASSWORD_MESSAGES.sessionRevoked)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Lista de usuários' })).not.toBeInTheDocument()
    // SESSION_REVOKED não tenta renovar.
    expect(refresh).not.toHaveBeenCalled()

    usersResponse = () => HttpResponse.json([])
    await entrar()

    await waitFor(() => expect(location().pathname).toBe('/usuarios'))
    expect(await screen.findByRole('heading', { name: 'Lista de usuários' })).toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
  })

  it('depois do login a conta perdeu a permissão da rota: cai em getFirstAllowedRoute, sem loop', async () => {
    usersResponse = revoked
    const location = renderSignedInAt('/usuarios')
    await waitFor(() => expect(location().pathname).toBe('/login'))
    expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/usuarios')

    // O admin tirou `canManageUsers`: o login devolve um token sem a permissão.
    loginToken = WITHOUT_USERS
    mePermissions = []
    await entrar()

    // O login volta a /usuarios, a rota recusa a conta e a manda para `/`
    // (a Início). Espera o endereço final antes de olhar a tela.
    await waitFor(() => expect(location().pathname).toBe('/'))
    expect(await screen.findByRole('heading', { name: 'Tela inicial' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Lista de usuários' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    // Estável: continua em / depois de mais um ciclo de renderização.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(location().pathname).toBe('/')
    expect(screen.getByRole('heading', { name: 'Tela inicial' })).toBeInTheDocument()
  })

  it('duas abas: o motivo gravado derruba a outra aba sem request', async () => {
    const location = renderSignedInAt('/usuarios')
    expect(await screen.findByRole('heading', { name: 'Lista de usuários' })).toBeInTheDocument()
    // Deixa a restauração (/auth/me) e o pedido da tela terminarem antes de contar.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    // A outra aba viu SESSION_REVOKED: grava o motivo e limpa o par.
    clearTokens('session_revoked')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })

    await waitFor(() => expect(location().pathname).toBe('/login'))
    expect((location().state as { from?: Location } | null)?.from?.pathname).toBe('/usuarios')
    expect(await screen.findByText(PASSWORD_MESSAGES.sessionRevoked)).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
