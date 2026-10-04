import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/use-auth'
import { clearTokens, readEndReason, saveTokens } from './storage/token-store'
import { getTokens } from '../../test/stored-tokens'
import { AUTH_SESSION_EXPIRED_EVENT, apiRequest } from '../../lib/api/api-client'
import { PASSWORD_MESSAGES } from './password-rules'
import { subscribeToApiUnavailable } from '../../lib/api/api-events'

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

// Vencido, mas com todas as claims (inclui `tokenVersion`): um token real de
// sessão ociosa, que o provider consegue ler sem validar a expiração.
const EXPIRED_COMPLETE = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
  JSON.stringify({
    sub: 'user-123',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    tokenVersion: 0,
    iat: 1000000000,
    exp: 1000000010,
  }),
).replace(/=+$/, '')}.signature`

// Access token válido de OUTRA conta (`sub` diferente).
const OTHER_ACCOUNT = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
  JSON.stringify({
    sub: 'user-999',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    tokenVersion: 0,
    iat: 1785443691,
    exp: 9999999999,
  }),
).replace(/=+$/, '')}.signature`

let lastChangeAuth: string | null = null
let lastChangeBody: unknown = null

const server = setupServer(
  http.post('*/auth/login', async ({ request }) => {
    const body = (await request.json()) as { login: string }
    // Corpo vazio (fora do contrato): nem par nem troca pendente.
    if (body.login === 'vazio@example.com') return new HttpResponse(null, { status: 204 })
    if (body.login === 'marcada@example.com') {
      return HttpResponse.json({
        mustChangePassword: true,
        reason: 'TEMPORARY_PASSWORD',
        passwordChangeToken: 'restrito',
      })
    }
    return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r1' })
  }),
  http.post('*/auth/change-password', async ({ request }) => {
    lastChangeAuth = request.headers.get('Authorization')
    lastChangeBody = await request.json()
    return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' })
  }),
  http.get('*/auth/me', () => HttpResponse.json({ id: 'user-123', permissions: [] })),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  localStorage.clear()
  sessionStorage.clear()
  lastChangeAuth = null
  lastChangeBody = null
})
afterAll(() => server.close())

function Probe() {
  const auth = useAuth()
  const [lastError, setLastError] = useState('')
  return (
    <div>
      <div data-testid="status">{auth.isAuthenticated ? 'auth' : 'guest'}</div>
      <div data-testid="pending">{auth.pendingPasswordChange?.reason ?? 'none'}</div>
      <div data-testid="notice">{auth.sessionNotice ?? ''}</div>
      <div data-testid="restore-failed">{auth.restoreFailed ? 'sim' : 'não'}</div>
      <div data-testid="no-membership">{auth.noActiveMembership ? 'sim' : 'não'}</div>
      <div data-testid="login-error">{auth.loginError ?? ''}</div>
      <button
        onClick={() =>
          auth.login({ login: 'vazio@example.com', password: 'senha-123' }).catch(() => {})
        }
      >
        login vazio
      </button>
      <button
        onClick={() =>
          auth.login({ login: 'normal@example.com', password: 'senha-123' }).catch(() => {})
        }
      >
        login normal tratado
      </button>
      <button onClick={auth.retrySessionRestore}>tentar de novo</button>
      <div data-testid="error">{lastError}</div>
      <div data-testid="profile">
        {`${auth.user?.name ?? '-'}|${auth.user?.role ?? '-'}|${(auth.user?.permissions ?? []).join(',')}`}
      </div>
      <button
        onClick={() => void auth.login({ login: 'marcada@example.com', password: 'temp-1234' })}
      >
        login marcada
      </button>
      <button
        onClick={() => void auth.login({ login: 'normal@example.com', password: 'senha-123' })}
      >
        login normal
      </button>
      <button
        onClick={() =>
          auth
            .completePasswordChange('nova-senha-1', 'nova-senha-1')
            .catch((error: unknown) =>
              setLastError(error instanceof Error ? error.name : String(error)),
            )
        }
      >
        trocar
      </button>
      <button onClick={auth.cancelPasswordChange}>sair</button>
      <button onClick={auth.logout}>sair da sessão</button>
      <button
        onClick={() =>
          auth
            .changeOwnPassword({
              currentPassword: 'atual-123',
              newPassword: 'nova-senha-2',
              confirmPassword: 'nova-senha-2',
            })
            .catch((error: unknown) =>
              setLastError(
                error instanceof Error ? `${error.name}: ${error.message}` : String(error),
              ),
            )
        }
      >
        trocar propria
      </button>
    </div>
  )
}

const renderProbe = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )

describe('AuthProvider — troca de senha (PP-45)', () => {
  it('login marcado não toca o storage compartilhado (pode ser a sessão viva de outra aba)', async () => {
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('guest'))
    // Outra aba entrou com outra conta depois que esta abriu.
    saveTokens({ accessToken: ACCESS, refreshToken: 'r-outra-aba' })
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    expect(getTokens()).toEqual({ accessToken: ACCESS, refreshToken: 'r-outra-aba' })
  })

  it('login marcado: fica pendente, não grava nada em storage', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()).toBeNull()
    const persisted = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(persisted).not.toContain('restrito')
    expect(persisted).not.toContain('temp-1234')
  })

  it('completePasswordChange usa o token restrito e a senha digitada, grava o par e limpa o pendente', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('trocar').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(lastChangeAuth).toBe('Bearer restrito')
    expect(lastChangeBody).toEqual({
      currentPassword: 'temp-1234',
      newPassword: 'nova-senha-1',
      confirmPassword: 'nova-senha-1',
    })
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(getTokens()?.refreshToken).toBe('r-novo')
  })

  it('troca aceita pela API mas sessão que não sobe: pendente limpo, erro próprio e retry não reenvia a senha antiga', async () => {
    let changeCalls = 0
    server.use(
      http.post('*/auth/change-password', () => {
        changeCalls += 1
        // Par que não passa em `validateAuthTokens`: `startSession` lança.
        return HttpResponse.json({ accessToken: 'nao-e-jwt', refreshToken: 'r-novo' })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )

    await act(async () => screen.getByText('trocar').click())
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('PasswordAlreadyChangedError'),
    )
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    expect(getTokens()).toBeNull()

    await act(async () => screen.getByText('trocar').click())
    expect(changeCalls).toBe(1)
  })

  it('fim de sessão por expiração com um par no storage também limpa o pendente', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    // Há uma sessão no storage (o fim anunciado é dela).
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    await act(async () => {
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it('fim de sessão anunciado com a troca pendente e o storage vazio é de uma requisição velha: o pendente fica (PP-203)', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    // A sessão restrita só vive em memória: nenhuma requisição dela anuncia
    // fim de sessão — o evento veio de uma requisição de antes do "Sair".
    await act(async () => {
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('cancelPasswordChange limpa o pendente sem sessão', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('sair').click())
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('changeOwnPassword manda o token da sessão e grava o par novo', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    expect(lastChangeAuth).toBe(`Bearer ${ACCESS}`)
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
  })

  it('changeOwnPassword mantém nome, papel e permissões do perfil e não chama /auth/me de novo', async () => {
    let meCalls = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls += 1
        return HttpResponse.json({
          id: 'user-123',
          name: 'Ana Admin',
          role: 'GAV_ADMIN',
          login: 'ana@gav.com.br',
          permissions: ['canManageUsers'],
        })
      }),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('profile')).toHaveTextContent('Ana Admin|GAV_ADMIN|canManageUsers'),
    )
    expect(meCalls).toBe(1)

    await act(async () => screen.getByText('trocar propria').click())
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))

    expect(screen.getByTestId('profile')).toHaveTextContent('Ana Admin|GAV_ADMIN|canManageUsers')
    expect(meCalls).toBe(1)
  })

  it('changeOwnPassword com token vencido renova sob o lock compartilhado e conclui', async () => {
    let refreshCount = 0
    server.use(
      http.post('*/auth/refresh', async () => {
        refreshCount += 1
        await new Promise((resolve) => setTimeout(resolve, 10))
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-renovado' })
      }),
      http.post('*/auth/change-password', async ({ request }) => {
        if (request.headers.get('Authorization') !== `Bearer ${ACCESS}`) {
          return HttpResponse.json(
            { statusCode: 401, message: 'Invalid or expired token' },
            { status: 401 },
          )
        }
        lastChangeAuth = request.headers.get('Authorization')
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' })
      }),
      http.get('*/vouchers', ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${ACCESS}`
          ? HttpResponse.json({ items: [] })
          : HttpResponse.json(
              { statusCode: 401, message: 'Invalid or expired token' },
              { status: 401 },
            ),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    // Sessão ociosa: o access token guardado venceu, o refresh token não.
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })

    await act(async () => {
      screen.getByText('trocar propria').click()
      await apiRequest('/vouchers')
    })

    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    expect(refreshCount).toBe(1)
    expect(lastChangeAuth).toBe(`Bearer ${ACCESS}`)
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
  })

  it('refresh antigo em voo recusado depois da troca voluntária não derruba a sessão nova', async () => {
    server.use(
      // O refresh do par antigo chega à API depois da troca: o tokenVersion
      // já subiu e ele volta 401 revogado.
      http.post('*/auth/refresh', async () => {
        await new Promise((resolve) => setTimeout(resolve, 30))
        return HttpResponse.json(
          { statusCode: 401, message: 'Token has been revoked' },
          { status: 401 },
        )
      }),
      http.get('*/vouchers', ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${ACCESS}` &&
        getTokens()?.refreshToken === 'r-novo'
          ? HttpResponse.json({ items: [] })
          : HttpResponse.json(
              { statusCode: 401, message: 'Invalid or expired token' },
              { status: 401 },
            ),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))

    await act(async () => {
      const pendingRequest = apiRequest('/vouchers')
      screen.getByText('trocar propria').click()
      await pendingRequest
    })

    expect(getTokens()?.refreshToken).toBe('r-novo')
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it.each([
    ['503', () => new HttpResponse(null, { status: 503 })],
    ['erro de rede', () => HttpResponse.error()],
    ['429', () => new HttpResponse(null, { status: 429 })],
    ['408', () => new HttpResponse(null, { status: 408 })],
    ['400 (4xx genérico não é recusa)', () => new HttpResponse(null, { status: 400 })],
  ])(
    'reload com refresh falhando por %s: mantém os tokens, não entra sem confirmar e explica',
    async (_label, refreshResponse) => {
      const me = vi.fn(() => HttpResponse.json({ id: 'user-123', permissions: [] }))
      const refresh = vi.fn(refreshResponse)
      server.use(http.post('*/auth/refresh', refresh), http.get('*/auth/me', me))
      saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
      renderProbe()
      // Uma tentativa só: repetir o refresh token pode bater num já rotacionado.
      await waitFor(() =>
        expect(screen.getByTestId('notice')).toHaveTextContent(
          PASSWORD_MESSAGES.sessionUnconfirmed,
        ),
      )
      expect(refresh).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('restore-failed')).toHaveTextContent('sim')
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(getTokens()).toEqual({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
      // Nada de /auth/me com um access token sabidamente vencido.
      expect(me).not.toHaveBeenCalled()
    },
  )

  it('reload com refresh que falha (503): UMA tentativa só — sem repetir o refresh token, "não confirmada" com "Tentar de novo"', async () => {
    let calls = 0
    server.use(
      http.post('*/auth/refresh', () => {
        calls += 1
        return new HttpResponse(null, { status: 503 })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('restore-failed')).toHaveTextContent('sim'))
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionUnconfirmed)
    // Nenhuma repetição automática depois de um tempo.
    await new Promise((resolve) => setTimeout(resolve, 1800))
    expect(calls).toBe(1)
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()).toEqual({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
  })

  it('"Tentar de novo" relê o storage: o par novo que outra aba gravou vale, sem refresh', async () => {
    let calls = 0
    server.use(
      http.post('*/auth/refresh', () => {
        calls += 1
        return new HttpResponse(null, { status: 503 })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('restore-failed')).toHaveTextContent('sim'))
    // Outra aba renovou enquanto isso.
    saveTokens({ accessToken: ACCESS, refreshToken: 'r-outra-aba' })
    await act(async () => screen.getByText('tentar de novo').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(calls).toBe(1)
    expect(getTokens()?.refreshToken).toBe('r-outra-aba')
  }, 10000)

  it('"Tentar de novo" depois de uma restauração sem confirmação reexecuta a restauração', async () => {
    let available = false
    server.use(
      http.post('*/auth/refresh', () =>
        available
          ? HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' })
          : new HttpResponse(null, { status: 503 }),
      ),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('restore-failed')).toHaveTextContent('sim'))
    available = true
    await act(async () => screen.getByText('tentar de novo').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(screen.getByTestId('restore-failed')).toHaveTextContent('não')
    expect(getTokens()?.refreshToken).toBe('r2')
  })

  it('login espera o /auth/me antes de pôr a sessão na tela (nada de redirecionar antes do perfil)', async () => {
    let release: () => void = () => {}
    server.use(
      http.get('*/auth/me', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return HttpResponse.json({ id: 'user-123', name: 'Ana do perfil', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r1'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    await act(async () => release())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(screen.getByTestId('profile')).toHaveTextContent('Ana do perfil')
  })

  it('login de conta sem vínculo: a sessão entra já marcada como sem vínculo (sem piscar listas)', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] }),
      ),
    )
    const seen: string[] = []
    function Recorder() {
      const auth = useAuth()
      if (auth.isAuthenticated) seen.push(auth.noActiveMembership ? 'sem-vinculo' : 'com-vinculo')
      return null
    }
    render(
      <AuthProvider>
        <Probe />
        <Recorder />
      </AuthProvider>,
    )
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(seen.length).toBeGreaterThan(0)
    expect(seen).not.toContain('com-vinculo')
  })

  it('login com /auth/me fora do ar: entra com os dados do token', async () => {
    server.use(http.get('*/auth/me', () => new HttpResponse(null, { status: 503 })))
    renderProbe()
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
  })

  // `/auth/me` que segura a entrada: a 1ª chamada é a do gate; as seguintes,
  // o `loadProfile` normal em segundo plano.
  function meGateThen(gate: () => Response | Promise<Response>) {
    let calls = 0
    const me = vi.fn(() => {
      calls += 1
      return calls === 1
        ? gate()
        : HttpResponse.json({
            id: 'user-123',
            name: 'Ana do perfil',
            permissions: [],
            memberships: [],
          })
    })
    server.use(http.get('*/auth/me', me))
    return me
  }

  it('reload: o /auth/me do gate estoura em 5 s (relógio falso) — entra com o token e o perfil chega em segundo plano', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const me = meGateThen(() => new Promise<never>(() => {}))
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1))
    await act(async () => {
      vi.advanceTimersByTime(4900)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    // Sem ficar só com o token: o `loadProfile` normal mescla o perfil.
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('Ana do perfil'))
    expect(screen.getByTestId('no-membership')).toHaveTextContent('sim')
    expect(me).toHaveBeenCalledTimes(2)
  })

  it('login: o /auth/me do gate estoura em 5 s (relógio falso) — entra e busca o perfil em segundo plano', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const me = meGateThen(() => new Promise<never>(() => {}))
    // O gate não acende o aviso global de "API fora do ar".
    const unavailable = vi.fn()
    onTestFinished(subscribeToApiUnavailable(unavailable))
    renderProbe()
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    await act(async () => {
      vi.advanceTimersByTime(5100)
    })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('Ana do perfil'))
    expect(screen.getByTestId('no-membership')).toHaveTextContent('sim')
    expect(unavailable).not.toHaveBeenCalled()
  })

  it('login: 401 no /auth/me do gate não renova ali; entra com o token e o loadProfile normal renova e mescla o perfil', async () => {
    const refresh = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/refresh', refresh))
    // 1ª chamada: o gate (401, não renova ali). 2ª: o loadProfile em segundo
    // plano, que recebe 401, renova e refaz (3ª).
    let background = 0
    server.use(
      http.get('*/auth/me', () => {
        background += 1
        return background <= 2
          ? HttpResponse.json({ statusCode: 401, message: 'Unauthorized' }, { status: 401 })
          : HttpResponse.json({
              id: 'user-123',
              name: 'Ana do perfil',
              permissions: [],
              memberships: [],
            })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('Ana do perfil'))
    expect(screen.getByTestId('no-membership')).toHaveTextContent('sim')
    // Só o loadProfile em segundo plano renovou (uma vez); o gate não.
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(getTokens()?.refreshToken).toBe('r2')
    expect(background).toBe(3)
  })

  it('login: outra conta entra durante a espera do /auth/me — o login avisa "outra conta", sem adotar o par', async () => {
    server.use(
      http.get('*/auth/me', () => {
        saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra' })
        return HttpResponse.json({ id: 'user-123', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login normal tratado').click())
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(
        PASSWORD_MESSAGES.otherAccountSignedIn,
      ),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()?.refreshToken).toBe('r-outra')
  })

  it('login: logout em outra aba durante a espera do /auth/me — sem aviso e sem loginError, só volta ao formulário', async () => {
    const me = vi.fn(() => {
      clearTokens('logout')
      return HttpResponse.json({ id: 'user-123', permissions: [] })
    })
    server.use(http.get('*/auth/me', me))
    renderProbe()
    await act(async () => screen.getByText('login normal tratado').click())
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(screen.getByTestId('login-error')).toHaveTextContent('')
  })

  it('troca obrigatória encerrada por logout durante a espera do /auth/me: ainda "a senha já foi alterada"', async () => {
    server.use(
      http.get('*/auth/me', () => {
        clearTokens('logout')
        return HttpResponse.json({ id: 'user-123', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('trocar').click())
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('PasswordAlreadyChangedError'),
    )
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('perfil em segundo plano de uma sessão antiga (logout e login de novo na mesma conta) não é aplicado', async () => {
    let releaseOld: () => void = () => {}
    let calls = 0
    server.use(
      http.get('*/auth/me', async () => {
        calls += 1
        // 1º: gate do 1º login (falha). 2º: segundo plano dele (segura).
        // 3º: gate do 2º login (perfil novo).
        if (calls === 1) return new HttpResponse(null, { status: 503 })
        if (calls === 2) {
          await new Promise<void>((resolve) => {
            releaseOld = resolve
          })
          return HttpResponse.json({
            id: 'user-123',
            name: 'Perfil velho',
            permissions: [],
            memberships: [],
          })
        }
        return HttpResponse.json({
          id: 'user-123',
          name: 'Perfil novo',
          permissions: [],
          memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }],
        })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(calls).toBe(2))
    await act(async () => screen.getByText('sair da sessão').click())
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('Perfil novo'))
    await act(async () => {
      releaseOld()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.getByTestId('profile')).toHaveTextContent('Perfil novo')
    expect(screen.getByTestId('no-membership')).toHaveTextContent('não')
  })

  it('troca obrigatória: a troca de senha de outra aba encerra a espera do /auth/me — "a senha já foi alterada"', async () => {
    server.use(
      http.get('*/auth/me', () => {
        clearTokens('password_changed')
        return HttpResponse.json({ id: 'user-123', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('trocar').click())
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('PasswordAlreadyChangedError'),
    )
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('reload: sessão expirada (recusa em outra aba) durante a espera do /auth/me — "sua sessão expirou"', async () => {
    server.use(
      http.get('*/auth/me', () => {
        clearTokens('expired')
        return HttpResponse.json({ id: 'user-123', permissions: [] })
      }),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('login: a sessão acaba durante a espera do /auth/me — o login mostra "sessão expirada", não um erro cru', async () => {
    server.use(
      http.get('*/auth/me', () => {
        clearTokens('expired')
        return HttpResponse.json({ id: 'user-123', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login normal tratado').click())
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('login-error')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
    expect(screen.getByTestId('login-error')).not.toHaveTextContent('Sessão encerrada')
  })

  it('troca obrigatória concluída espera o /auth/me antes de entrar (a pendente fica até lá)', async () => {
    let releaseMe: () => void = () => {}
    server.use(
      http.get('*/auth/me', async () => {
        await new Promise<void>((resolve) => {
          releaseMe = resolve
        })
        return HttpResponse.json({ id: 'user-123', name: 'Ana do perfil', permissions: [] })
      }),
    )
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('trocar').click())
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD')
    await act(async () => releaseMe())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('profile')).toHaveTextContent('Ana do perfil')
  })

  it('reload: storage limpo por RECUSA em outra aba durante a restauração: "Sua sessão expirou"', async () => {
    server.use(
      http.post('*/auth/refresh', () => {
        clearTokens('expired')
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('outra aba limpa o par por recusa (evento storage): esta aba mostra "Sua sessão expirou"', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    clearTokens('expired')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it('reload: storage limpo por outra aba durante a restauração é logout silencioso, sem aviso', async () => {
    server.use(
      http.post('*/auth/refresh', () => {
        clearTokens()
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('restore-failed')).toBeInTheDocument())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(screen.getByTestId('restore-failed')).toHaveTextContent('não')
    expect(getTokens()).toBeNull()
  })

  it('reload com refresh 403: encerra a sessão com o aviso (só 401/403 são recusa)', async () => {
    server.use(http.post('*/auth/refresh', () => new HttpResponse(null, { status: 403 })))
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()).toBeNull()
  })

  it('reload: outra aba grava um par novo enquanto a restauração renova — a falha do par antigo não apaga o novo', async () => {
    server.use(
      http.post('*/auth/refresh', () => {
        saveTokens({ accessToken: ACCESS, refreshToken: 'r-outra-aba' })
        return new HttpResponse(null, { status: 401 })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(getTokens()).toEqual({ accessToken: ACCESS, refreshToken: 'r-outra-aba' })
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('logout e novo login com a troca voluntária em voo: tudo pela trava, e o par final é o do login', async () => {
    let release: () => void = () => {}
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-da-troca' })
      }),
      http.post('*/auth/login', () =>
        HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-login' }),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await act(async () => screen.getByText('sair da sessão').click())
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    // O login grava o par só depois que a troca (dona da trava) termina e o
    // logout limpa: a ordem é a da fila da trava.
    await act(async () => screen.getByText('login normal').click())
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(getTokens()?.refreshToken).toBe('r-login')
  })

  it('outra conta entra (outra aba) com a troca voluntária em voo: a resposta não troca o par dela', async () => {
    let release: () => void = () => {}
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-da-troca' })
      }),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    // A outra aba grava o par de outra conta no storage compartilhado.
    saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    // Sem Web Locks (jsdom), a gravação de fora no meio é o risco aceito; o
    // par dela nunca é sobrescrito pela resposta da troca.
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    expect(screen.getByTestId('error')).toHaveTextContent('SessionEndedError')
    // A tela não fica "viva" com uma sessão que não é mais a dela.
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('fim de sessão anunciado logo após o logout, antes de re-renderizar, não deixa aviso', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => {
      screen.getByText('sair da sessão').click()
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('reload com token vencido e refresh 401 revogado (conta marcada pelo admin) vai ao login com o aviso de sessão', async () => {
    // O que a API responde de fato quando o administrador marca a conta
    // durante a sessão: `bumpTokenVersion` revoga o refresh token, sem `code`.
    server.use(
      http.post('*/auth/refresh', () =>
        HttpResponse.json({ statusCode: 401, message: 'Token has been revoked' }, { status: 401 }),
      ),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()).toBeNull()
  })

  it('reload com token vencido: restoreSession e uma requisição simultânea fazem um único refresh', async () => {
    let refreshCount = 0
    server.use(
      http.post('*/auth/refresh', async () => {
        refreshCount += 1
        await new Promise((resolve) => setTimeout(resolve, 20))
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-renovado' })
      }),
      http.get('*/vouchers', ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${ACCESS}`
          ? HttpResponse.json({ items: [] })
          : HttpResponse.json(
              { statusCode: 401, message: 'Invalid or expired token' },
              { status: 401 },
            ),
      ),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    const pendingRequest = apiRequest('/vouchers')
    renderProbe()
    await act(async () => {
      await pendingRequest
    })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(refreshCount).toBe(1)
    expect(getTokens()?.refreshToken).toBe('r-renovado')
  })

  it('login normal depois de um pendente limpa o pendente (não coexiste com sessão real)', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
  })

  it('sessão ativa cujo refresh é revogado no meio do uso cai no login com o aviso de sessão', async () => {
    server.use(
      http.post('*/auth/refresh', () =>
        HttpResponse.json({ statusCode: 401, message: 'Token has been revoked' }, { status: 401 }),
      ),
      http.get('*/vouchers', () =>
        HttpResponse.json(
          { statusCode: 401, message: 'Invalid or expired token' },
          { status: 401 },
        ),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => {
      await apiRequest('/vouchers').catch(() => undefined)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it('troca voluntária em voo e "Sair": a sessão não volta, e o login avisa que a senha mudou', async () => {
    let release: () => void = () => {}
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' })
      }),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await act(async () => screen.getByText('sair da sessão').click())
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    // "Sair" limpa NA HORA, sem esperar a troca que segura a trava.
    expect(getTokens()).toBeNull()

    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    // A limpeza do logout esperou a troca (dona da trava) e veio por último.
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    // A troca FOI aceita no servidor: o login avisa que a senha mudou.
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
  })

  it('requisição em voo que volta 401 depois do logout nesta aba não deixa aviso de sessão', async () => {
    let release: () => void = () => {}
    server.use(
      http.get('*/vouchers', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return new HttpResponse(null, { status: 401 })
      }),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    const request = apiRequest('/vouchers').catch(() => undefined)
    await act(async () => screen.getByText('sair da sessão').click())
    await act(async () => {
      release()
      await request
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('requisição saindo com o storage vazio (logout em outra aba): o 401 volta como veio, sem limpar nem anunciar', async () => {
    server.use(http.get('*/vouchers', () => new HttpResponse(null, { status: 401 })))
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    // Logout na outra aba: o localStorage é compartilhado.
    clearTokens()
    let failure: unknown
    await act(async () => {
      await apiRequest('/vouchers').catch((error: unknown) => {
        failure = error
      })
    })
    expect(failure).toMatchObject({ status: 401 })
    // Quem encerra esta aba é o evento `storage` da outra (teste abaixo).
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('login com corpo vazio: "Resposta de autenticação inválida", sem sessão nem pendente', async () => {
    renderProbe()
    await act(async () => screen.getByText('login vazio').click())
    await waitFor(() =>
      expect(screen.getByTestId('login-error')).toHaveTextContent(
        'Resposta de autenticação inválida',
      ),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(getTokens()).toBeNull()
  })

  it('troca voluntária aceita com par ilegível: limpa com o motivo "senha alterada" e avisa que a senha mudou', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'nao-e-jwt', refreshToken: 'r-novo' }),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('PasswordAlreadyChangedError'),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('password_changed')
  })

  it('outra aba limpa o par pela troca de senha (evento storage): esta aba avisa que a senha mudou, não "expirou"', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    clearTokens('password_changed')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
  })

  it('reload: storage limpo pela troca de senha em outra aba durante a restauração: avisa que a senha mudou', async () => {
    server.use(
      http.post('*/auth/refresh', () => {
        clearTokens('password_changed')
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' })
      }),
    )
    saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() =>
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged),
    )
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('logout em outra aba (evento storage) encerra esta aba na hora, sem aviso de expiração', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    clearTokens()
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('requisição concorrente com a troca voluntária em voo espera a troca e refaz com o par novo, sem refresh', async () => {
    // Ordem exata: (1) a troca sai; (2) uma requisição de fundo leva 401 e
    // pede o refresh; (3) o refresh espera a troca (trava de credencial) em
    // vez de gastar o refresh token que a troca revoga; (4) a troca grava o
    // par novo; (5) a requisição refaz com ele.
    let releaseChange: () => void = () => {}
    const refresh = vi.fn(() => new HttpResponse(null, { status: 401 }))
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          releaseChange = resolve
        })
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-da-troca' })
      }),
      http.get('*/vouchers', () =>
        getTokens()?.refreshToken === 'r-da-troca'
          ? HttpResponse.json({ items: [] })
          : new HttpResponse(null, { status: 401 }),
      ),
      http.post('*/auth/refresh', refresh),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    let result: unknown
    const request = apiRequest('/vouchers').then((value) => {
      result = value
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    // A requisição está à espera da troca: nada derrubado, nada renovado.
    expect(result).toBeUndefined()
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(getTokens()?.refreshToken).toBe('r1')

    await act(async () => {
      releaseChange()
      await request
    })
    expect(result).toEqual({ items: [] })
    expect(refresh).not.toHaveBeenCalled()
    expect(getTokens()?.refreshToken).toBe('r-da-troca')
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('troca que falha com uma requisição concorrente: o refresh roda depois dela e, recusado, encerra a sessão', async () => {
    let releaseChange: () => void = () => {}
    const refresh = vi.fn(() => new HttpResponse(null, { status: 401 }))
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          releaseChange = resolve
        })
        return HttpResponse.json(
          { code: 'CURRENT_PASSWORD_INVALID', message: 'x' },
          { status: 422 },
        )
      }),
      http.get('*/vouchers', () => new HttpResponse(null, { status: 401 })),
      http.post('*/auth/refresh', refresh),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    const request = apiRequest('/vouchers').catch(() => undefined)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    await act(async () => {
      releaseChange()
      await request
    })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it.each([401, 403])(
    'troca voluntária com token vencido e refresh recusado (%i): SessionEndedError e aviso no login',
    async (refusal) => {
      server.use(
        http.post('*/auth/change-password', () =>
          HttpResponse.json({ statusCode: 401, message: 'expired' }, { status: 401 }),
        ),
        http.post('*/auth/refresh', () =>
          HttpResponse.json(
            { code: 'REFRESH_TOKEN_REVOKED', message: 'revoked' },
            { status: refusal },
          ),
        ),
      )
      saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
      renderProbe()
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
      await act(async () => screen.getByText('trocar propria').click())
      await waitFor(() =>
        expect(screen.getByTestId('error')).toHaveTextContent('SessionEndedError'),
      )
      expect(getTokens()).toBeNull()
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
    },
  )

  it('outra conta entra em outra aba (evento storage): esta aba sai com o aviso e não apaga o par dela', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra' })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.otherAccountSignedIn)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra' })
  })

  it('logout voluntário não deixa aviso de sessão', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('sair da sessão').click())
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('login novo apaga o aviso de sessão', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => {
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })
})
