import { render, screen, waitFor, act } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../lib/api/api-client'
import { subscribeToApiUnavailable } from '../../lib/api/api-events'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/use-auth'
import { clearTokens } from './storage/token-store'
import { getTokens } from '../../test/stored-tokens'

const MOCK_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

const MOCK_REFRESH_TOKEN = 'refresh-token-123'
const MOCK_EXPIRED_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJpYXQiOjEwMDAwMDAwMDAsImV4cCI6MTAwMDAwMDAxMH0.signature'

const server = setupServer(
  http.post('*/auth/login', async ({ request }) => {
    const body = (await request.json()) as { email?: string; login?: string }
    if (body.login === 'invalid@example.com') {
      return new HttpResponse(null, { status: 401 })
    }
    if (body.login === 'malformed@example.com') {
      return HttpResponse.json({ accessToken: 'invalid', refreshToken: MOCK_REFRESH_TOKEN })
    }

    return HttpResponse.json({
      accessToken: MOCK_ACCESS_TOKEN,
      refreshToken: MOCK_REFRESH_TOKEN,
    })
  }),

  http.post('*/auth/refresh', () => {
    return HttpResponse.json({
      accessToken: MOCK_ACCESS_TOKEN,
      refreshToken: 'new-refresh-token-456',
    })
  }),

  http.post('*/auth/logout', () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('*/protected-resource', ({ request }) => {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader || authHeader === 'Bearer old-expired-token') {
      return new HttpResponse(null, { status: 401 })
    }

    return HttpResponse.json({ data: 'secret data' })
  }),

  http.get('*/always-unauthorized', () => {
    return new HttpResponse(null, { status: 401 })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
})
afterAll(() => server.close())

function TestAuthComponent() {
  const { user, isAuthenticated, login, logout, loginError } = useAuth()

  return (
    <div>
      <div data-testid="user-id">{user?.id ?? 'none'}</div>
      <div data-testid="auth-status">{isAuthenticated ? 'authenticated' : 'guest'}</div>
      {loginError && <div data-testid="login-error">{loginError}</div>}
      <button
        type="button"
        onClick={() => void login({ email: 'gav.central@example.com', password: 's3cret' })}
      >
        Login Success
      </button>
      <button
        type="button"
        onClick={() =>
          login({ email: 'malformed@example.com', password: 's3cret' }).catch(() => {})
        }
      >
        Login Malformed
      </button>
      <button
        type="button"
        onClick={() => login({ email: 'invalid@example.com', password: 'wrong' }).catch(() => {})}
      >
        Login Fail
      </button>
      <button type="button" onClick={logout}>
        Logout
      </button>
    </div>
  )
}

describe('Auth Integration', () => {
  it('deve realizar login com sucesso e armazenar tokens', async () => {
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )

    expect(screen.getByTestId('auth-status')).toHaveTextContent('guest')

    await act(async () => {
      screen.getByText('Login Success').click()
    })

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated')
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-123')
    })

    const storedTokens = getTokens()
    expect(storedTokens?.accessToken).toBe(MOCK_ACCESS_TOKEN)
    expect(storedTokens?.refreshToken).toBe(MOCK_REFRESH_TOKEN)
  })

  it('deve exibir erro em caso de credenciais inválidas', async () => {
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )

    await act(async () => {
      const loginFailBtn = screen.getByText('Login Fail')
      loginFailBtn.click()
    })

    await waitFor(() => {
      expect(screen.getByTestId('login-error')).toBeInTheDocument()
      expect(screen.getByTestId('auth-status')).toHaveTextContent('guest')
    })
  })

  it('não deve armazenar uma resposta de login com token inválido', async () => {
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )

    await act(async () => {
      screen.getByText('Login Malformed').click()
    })

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('guest')
      expect(screen.getByTestId('login-error')).toBeInTheDocument()
    })
    expect(getTokens()).toBeNull()
  })

  it('deve restaurar uma sessão válida armazenada', async () => {
    localStorage.setItem('pagana_access_token', MOCK_ACCESS_TOKEN)
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated')
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-123')
    })
  })

  it('deve renovar o token ao restaurar uma sessão expirada', async () => {
    localStorage.setItem('pagana_access_token', MOCK_EXPIRED_ACCESS_TOKEN)
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated')
    })
    expect(getTokens()?.accessToken).toBe(MOCK_ACCESS_TOKEN)
  })

  it('deve renovar o token (refresh token) automaticamente ao receber HTTP 401 em rotas protegidas', async () => {
    // 1. Armazena token antigo/expirado
    localStorage.setItem('pagana_access_token', 'old-expired-token')
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

    // 2. Faz uma chamada a um recurso protegido
    const result = await apiRequest<{ data: string }>('/protected-resource', { op: 'auth.me' })

    // 3. A requisição deve ter recuperado e retornado com o novo token
    expect(result.data).toBe('secret data')

    const tokens = getTokens()
    expect(tokens?.accessToken).toBe(MOCK_ACCESS_TOKEN)
    expect(tokens?.refreshToken).toBe('new-refresh-token-456')
  })

  it('deve tentar renovar apenas uma vez quando a rota continuar respondendo 401', async () => {
    const refreshHandler = vi.fn(() =>
      HttpResponse.json({
        accessToken: MOCK_ACCESS_TOKEN,
        refreshToken: 'new-refresh-token-456',
      }),
    )
    server.use(http.post('*/auth/refresh', refreshHandler))
    localStorage.setItem('pagana_access_token', 'old-expired-token')
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

    window.sessionStorage.setItem('list-state:/users', 'q=private-email')
    await expect(apiRequest('/always-unauthorized', { op: 'auth.me' })).rejects.toMatchObject({
      status: 401,
    })

    expect(window.sessionStorage.getItem('list-state:/users')).toBeNull()
    expect(refreshHandler).toHaveBeenCalledTimes(1)
    expect(getTokens()).toBeNull()
  })

  it('deve notificar o health quando o refresh falhar por indisponibilidade', async () => {
    server.use(http.post('*/auth/refresh', () => new HttpResponse(null, { status: 503 })))
    localStorage.setItem('pagana_access_token', 'old-expired-token')
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)
    const healthListener = vi.fn()
    const unsubscribe = subscribeToApiUnavailable(healthListener)

    await expect(apiRequest('/protected-resource', { op: 'auth.me' })).rejects.toMatchObject({
      status: 503,
    })

    expect(healthListener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
  it('clears saved list filters on logout while preserving other session data', async () => {
    localStorage.setItem('pagana_access_token', MOCK_ACCESS_TOKEN)
    localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)
    window.sessionStorage.setItem('list-state:/users', 'q=private-email')
    window.sessionStorage.setItem('list-state:/vouchers', 'establishment=old-partner')
    window.sessionStorage.setItem('other-feature', 'keep')
    render(
      <AuthProvider>
        <TestAuthComponent />
      </AuthProvider>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'),
    )
    await act(async () => {
      screen.getByText('Logout').click()
    })
    expect(window.sessionStorage.getItem('list-state:/users')).toBeNull()
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBeNull()
    expect(window.sessionStorage.getItem('other-feature')).toBe('keep')
    expect(getTokens()).toBeNull()
    await act(async () => {
      screen.getByText('Login Success').click()
    })
    // Wait for the full login (/auth/me included) before teardown ends the session.
    await waitFor(() =>
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'),
    )
    expect(window.sessionStorage.getItem('list-state:/users')).toBeNull()
  })

  // PP-446: "Sair" revoga a sessão de refresh no servidor (PP-444), não só
  // limpa o aparelho.
  describe('PP-446 — "Sair" revoga a sessão no servidor', () => {
    it('chama POST /auth/logout com o refresh token atual, uma única vez, e limpa a sessão local', async () => {
      const logoutHandler = vi.fn(
        (_info: { request: Request }) => new HttpResponse(null, { status: 204 }),
      )
      server.use(http.post('*/auth/logout', logoutHandler))
      localStorage.setItem('pagana_access_token', MOCK_ACCESS_TOKEN)
      localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

      render(
        <AuthProvider>
          <TestAuthComponent />
        </AuthProvider>,
      )
      await waitFor(() =>
        expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'),
      )

      await act(async () => {
        screen.getByText('Logout').click()
      })

      // A limpeza local é síncrona — não espera a resposta do servidor.
      expect(getTokens()).toBeNull()
      await waitFor(() => expect(logoutHandler).toHaveBeenCalledTimes(1))
      const request = logoutHandler.mock.calls[0][0].request
      await expect(request.json()).resolves.toEqual({ refreshToken: MOCK_REFRESH_TOKEN })
    })

    it.each([
      ['falha de rede', () => HttpResponse.error()],
      ['401', () => new HttpResponse(null, { status: 401 })],
      ['404 (API antiga, sem a rota)', () => new HttpResponse(null, { status: 404 })],
    ])('com %s em /auth/logout, a sessão local é limpa do mesmo jeito', async (_label, respond) => {
      server.use(http.post('*/auth/logout', respond))
      localStorage.setItem('pagana_access_token', MOCK_ACCESS_TOKEN)
      localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

      render(
        <AuthProvider>
          <TestAuthComponent />
        </AuthProvider>,
      )
      await waitFor(() =>
        expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'),
      )

      await act(async () => {
        screen.getByText('Logout').click()
      })

      expect(getTokens()).toBeNull()
      expect(screen.getByTestId('auth-status')).toHaveTextContent('guest')
    })

    // Fim de sessão causado pelo SISTEMA (refresh recusado) nunca é "Sair" —
    // não deve chamar a rota de revogação.
    it('um fim de sessão pelo sistema (refresh recusado) não chama POST /auth/logout', async () => {
      const logoutHandler = vi.fn(() => new HttpResponse(null, { status: 204 }))
      server.use(
        http.post('*/auth/logout', logoutHandler),
        http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
      )
      localStorage.setItem('pagana_access_token', 'old-expired-token')
      localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

      await expect(apiRequest('/protected-resource', { op: 'auth.me' })).rejects.toMatchObject({
        status: 401,
      })

      expect(getTokens()).toBeNull()
      expect(logoutHandler).not.toHaveBeenCalled()
    })

    // Multi-aba: só a aba que INICIA o "Sair" chama a rota. A que só reage
    // ao evento `storage` (outra aba já limpou o par) não chama de novo.
    it('aba que só reage a um "Sair" de outra aba não chama POST /auth/logout', async () => {
      const logoutHandler = vi.fn(() => new HttpResponse(null, { status: 204 }))
      server.use(http.post('*/auth/logout', logoutHandler))
      localStorage.setItem('pagana_access_token', MOCK_ACCESS_TOKEN)
      localStorage.setItem('pagana_refresh_token', MOCK_REFRESH_TOKEN)

      render(
        <AuthProvider>
          <TestAuthComponent />
        </AuthProvider>,
      )
      await waitFor(() =>
        expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'),
      )

      // Simula a OUTRA aba: a escrita real de `clearTokens('logout')` já
      // aconteceu lá (não aqui); esta aba só recebe o evento `storage`.
      clearTokens('logout')
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
      })

      await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('guest'))
      expect(logoutHandler).not.toHaveBeenCalled()
    })
  })
})
