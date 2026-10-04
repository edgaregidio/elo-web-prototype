import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/use-auth'
import { clearTokens, getTokens, saveTokens } from './storage/token-storage'
import { AUTH_SESSION_EXPIRED_EVENT, apiRequest } from '../../lib/api/api-client'
import { PASSWORD_MESSAGES } from './password-rules'

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

// Mesmo token vencido de AuthIntegration.test.tsx (exp no passado).
const EXPIRED =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJpYXQiOjEwMDAwMDAwMDAsImV4cCI6MTAwMDAwMDAxMH0.signature'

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

let lastChangeAuth: string | null = null
let lastChangeBody: unknown = null

const server = setupServer(
  http.post('*/auth/login', async ({ request }) => {
    const body = (await request.json()) as { login: string }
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
              setLastError(error instanceof Error ? error.message : String(error)),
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
  it('login marcado com um par antigo no storage: o par é limpo', async () => {
    // Ex.: sessão expirada que não foi limpa e outro login, já marcado.
    localStorage.setItem('pagana_access_token', 'velho')
    localStorage.setItem('pagana_refresh_token', 'r-velho')
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('notice')).toBeInTheDocument())
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    expect(localStorage.getItem('pagana_refresh_token')).toBeNull()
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

  it('fim de sessão por expiração também limpa o pendente', async () => {
    renderProbe()
    await act(async () => screen.getByText('login marcada').click())
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    await act(async () => {
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByTestId('pending')).toHaveTextContent('none')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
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
    saveTokens({ accessToken: EXPIRED, refreshToken: 'r1' })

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
  ])(
    'reload com refresh falhando por %s: mantém os tokens, não entra sem confirmar e explica',
    async (_label, refreshResponse) => {
      const me = vi.fn(() => HttpResponse.json({ id: 'user-123', permissions: [] }))
      server.use(http.post('*/auth/refresh', refreshResponse), http.get('*/auth/me', me))
      saveTokens({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
      renderProbe()
      await waitFor(() =>
        expect(screen.getByTestId('notice')).toHaveTextContent(
          PASSWORD_MESSAGES.sessionUnconfirmed,
        ),
      )
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(getTokens()).toEqual({ accessToken: EXPIRED_COMPLETE, refreshToken: 'r1' })
      // Nada de /auth/me com um access token sabidamente vencido.
      expect(me).not.toHaveBeenCalled()
    },
  )

  it('reload com refresh 400 (4xx que não é 408/429): encerra a sessão com o aviso', async () => {
    server.use(http.post('*/auth/refresh', () => new HttpResponse(null, { status: 400 })))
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

  it('logout e novo login com a troca voluntária em voo: a resposta não troca o par da sessão nova', async () => {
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
    await act(async () => screen.getByText('sair da sessão').click())
    await act(async () => screen.getByText('login normal').click())
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(getTokens()?.refreshToken).toBe('r1')

    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    // O par da sessão nova (do login) continua; o da troca antiga é descartado.
    expect(getTokens()?.refreshToken).toBe('r1')
    expect(screen.getByTestId('error')).toHaveTextContent(PASSWORD_MESSAGES.changedSignInAgain)
  })

  it('outra conta entra (outra aba) com a troca voluntária em voo: a resposta não troca o par dela', async () => {
    const OTHER = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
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
    saveTokens({ accessToken: OTHER, refreshToken: 'r-outra-conta' })
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(getTokens()).toEqual({ accessToken: OTHER, refreshToken: 'r-outra-conta' })
    expect(screen.getByTestId('error')).toHaveTextContent(PASSWORD_MESSAGES.changedSignInAgain)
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
    saveTokens({ accessToken: EXPIRED, refreshToken: 'r1' })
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

  it('troca voluntária em voo e "Sair": a resposta não ressuscita a sessão', async () => {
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

    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(screen.getByTestId('error')).toHaveTextContent('Sessão encerrada')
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

  it('storage limpo por outra aba (logout lá): a próxima requisição encerra esta aba em silêncio', async () => {
    server.use(http.get('*/vouchers', () => new HttpResponse(null, { status: 401 })))
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    // Logout na outra aba: o localStorage é compartilhado.
    clearTokens()
    await act(async () => {
      await apiRequest('/vouchers').catch(() => undefined)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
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

  it('refresh recusado ENQUANTO a troca voluntária está em voo, troca aceita depois: a sessão segue com o par novo', async () => {
    // Ordem exata: (1) a troca sai com o access token ainda válido; (2) uma
    // requisição de fundo leva 401 e dispara o refresh com R0; (3) o refresh
    // volta 401 (R0 revogado pela troca já aceita no servidor); (4) só então
    // chega a resposta da troca, com o par novo.
    let releaseChange: () => void = () => {}
    server.use(
      http.post('*/auth/change-password', async () => {
        await new Promise<void>((resolve) => {
          releaseChange = resolve
        })
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-da-troca' })
      }),
      http.get('*/vouchers', () => new HttpResponse(null, { status: 401 })),
      http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await act(async () => {
      await apiRequest('/vouchers').catch(() => undefined)
    })
    // A recusa ficou à espera da troca: nada derrubado ainda.
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(getTokens()?.refreshToken).toBe('r1')

    await act(async () => {
      releaseChange()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(getTokens()?.refreshToken).toBe('r-da-troca')
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('refresh recusado enquanto a troca está em voo, troca que falha: aí a sessão acaba', async () => {
    let releaseChange: () => void = () => {}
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
      http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    await act(async () => screen.getByText('trocar propria').click())
    await act(async () => {
      await apiRequest('/vouchers').catch(() => undefined)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    await act(async () => {
      releaseChange()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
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
