import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/use-auth'
import { clearTokens, readEndReason, saveTokens } from './storage/token-store'
import { getTokens } from '../../test/stored-tokens'
import { SessionGoneError, apiRequest } from '../../lib/api/api-client'
import { PASSWORD_MESSAGES } from './password-rules'
import { updateUser } from '../users/api/users-api'

/** Access token legível de `user-123`; `iat` distingue um par do outro. */
function accessToken(iat: number) {
  return `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
    JSON.stringify({
      sub: 'user-123',
      tenant: 'gav',
      establishmentId: null,
      permissions: [],
      tokenVersion: 0,
      iat,
      exp: 9999999999,
    }),
  ).replace(/=+$/, '')}.signature`
}

const OLD_ACCESS = accessToken(1785443691)
const NEW_ACCESS = accessToken(1785443999)

const revoked = () =>
  HttpResponse.json({ statusCode: 401, message: 'Token has been revoked' }, { status: 401 })

let patchAuth: string | null = null

const server = setupServer(
  http.get('*/auth/me', () => HttpResponse.json({ id: 'user-123', permissions: [] })),
  http.patch('*/users/user-123', ({ request }) => {
    patchAuth = request.headers.get('Authorization')
    return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', active: false })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  localStorage.clear()
  patchAuth = null
})
afterAll(() => server.close())

function Probe() {
  const auth = useAuth()
  const [outcome, setOutcome] = useState('')
  const run = (input: Parameters<typeof updateUser>[1], reason: 'access_changed' | 'deactivated') =>
    auth
      .endOwnSessionAfter((lock) => updateUser('user-123', input, lock), reason)
      .then(
        () => setOutcome('ok'),
        (error: unknown) => setOutcome(error instanceof Error ? error.name : String(error)),
      )
  return (
    <div>
      <div data-testid="status">{auth.isAuthenticated ? 'auth' : 'guest'}</div>
      <div data-testid="notice">{auth.sessionNotice ?? ''}</div>
      <div data-testid="outcome">{outcome}</div>
      <button onClick={() => void run({ active: false }, 'deactivated')}>desativar a mim</button>
      <button onClick={() => void run({ pagana: false }, 'access_changed')}>tirar pagana</button>
      <button onClick={auth.logout}>sair da sessão</button>
      <button
        onClick={() =>
          void auth
            .changeOwnPassword({
              currentPassword: 'atual-123',
              newPassword: 'nova-senha-2',
              confirmPassword: 'nova-senha-2',
            })
            .then(() => setOutcome('senha ok'))
        }
      >
        trocar propria
      </button>
    </div>
  )
}

async function renderSignedIn() {
  saveTokens({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
}

describe('AuthProvider — escrita do próprio usuário que encerra a sessão (PP-203)', () => {
  it('desativar a própria conta: o PATCH vale, a sessão acaba com o aviso de conta desativada', async () => {
    await renderSignedIn()
    await act(async () => screen.getByText('desativar a mim').click())

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('ok'))
    expect(patchAuth).toBe(`Bearer ${OLD_ACCESS}`)
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('deactivated')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.ownAccountDeactivated)
  })

  it('retirar o próprio pagana: "Seus acessos mudaram", não "sessão expirou"', async () => {
    await renderSignedIn()
    await act(async () => screen.getByText('tirar pagana').click())

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('ok'))
    expect(readEndReason()).toBe('access_changed')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.accessChanged)
  })

  it('requisição que leva 401 (token revogado) durante o PATCH espera por ele e desiste sem refresh nem "sessão expirou"', async () => {
    let releasePatch: () => void = () => {}
    const refresh = vi.fn(revoked)
    server.use(
      http.patch('*/users/user-123', async () => {
        await new Promise<void>((resolve) => {
          releasePatch = resolve
        })
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', pagana: false })
      }),
      // PP-180: depois do commit, o access token antigo leva 401 na hora.
      http.get('*/vouchers', revoked),
      http.post('*/auth/refresh', refresh),
    )
    await renderSignedIn()
    await act(async () => screen.getByText('tirar pagana').click())
    let failure: unknown
    const request = apiRequest('/vouchers').catch((error: unknown) => {
      failure = error
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    // A requisição está à espera do PATCH (trava de credencial): nada renovado.
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByTestId('status')).toHaveTextContent('auth')

    await act(async () => {
      releasePatch()
      await request
    })
    expect(failure).toBeInstanceOf(SessionGoneError)
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.accessChanged)
  })

  it('PATCH recusado (400): a sessão segue e o erro volta como veio', async () => {
    server.use(
      http.patch('*/users/user-123', () =>
        HttpResponse.json({ statusCode: 400, message: 'bad' }, { status: 400 }),
      ),
    )
    await renderSignedIn()
    await act(async () => screen.getByText('tirar pagana').click())

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('ApiError'))
    expect(getTokens()).toEqual({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('PATCH com a sessão já revogada (401 e refresh recusado): SessionEndedError, aviso de sessão expirada', async () => {
    server.use(http.patch('*/users/user-123', revoked), http.post('*/auth/refresh', revoked))
    await renderSignedIn()
    await act(async () => screen.getByText('desativar a mim').click())

    await waitFor(() =>
      expect(screen.getByTestId('outcome')).toHaveTextContent('SessionEndedError'),
    )
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it('"Sair" com o PATCH em voo: o fim fica silencioso', async () => {
    let releasePatch: () => void = () => {}
    server.use(
      http.patch('*/users/user-123', async () => {
        await new Promise<void>((resolve) => {
          releasePatch = resolve
        })
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', active: false })
      }),
    )
    await renderSignedIn()
    await act(async () => screen.getByText('desativar a mim').click())
    await act(async () => screen.getByText('sair da sessão').click())
    await act(async () => {
      releasePatch()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('logout')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it.each([
    ['access_changed', PASSWORD_MESSAGES.accessChanged],
    ['deactivated', PASSWORD_MESSAGES.ownAccountDeactivated],
  ] as const)(
    'outra aba encerrou a sessão por %s (evento storage): esta aba sai com o mesmo aviso',
    async (reason, notice) => {
      await renderSignedIn()
      clearTokens(reason)
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
      })
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(screen.getByTestId('notice')).toHaveTextContent(notice)
    },
  )
})

describe('AuthProvider — troca voluntária em /conta continua valendo com o PP-180', () => {
  it('requisição que saiu com o token antigo e voltou 401 depois da troca refaz com o par novo, sem refresh', async () => {
    let releaseVouchers: () => void = () => {}
    const refresh = vi.fn(revoked)
    const sentWith: (string | null)[] = []
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' }),
      ),
      http.post('*/auth/refresh', refresh),
      http.get('*/vouchers', async ({ request }) => {
        const auth = request.headers.get('Authorization')
        sentWith.push(auth)
        if (auth === `Bearer ${NEW_ACCESS}`) return HttpResponse.json({ items: [] })
        // Saiu com o par antigo; a resposta só chega depois que a troca
        // subiu o `tokenVersion` — e o guard (PP-180) recusa na hora.
        await new Promise<void>((resolve) => {
          releaseVouchers = resolve
        })
        return revoked()
      }),
    )
    await renderSignedIn()
    let result: unknown
    const request = apiRequest('/vouchers').then((value) => {
      result = value
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await act(async () => screen.getByText('trocar propria').click())
    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('senha ok'))

    await act(async () => {
      releaseVouchers()
      await request
    })
    expect(result).toEqual({ items: [] })
    expect(sentWith).toEqual([`Bearer ${OLD_ACCESS}`, `Bearer ${NEW_ACCESS}`])
    expect(refresh).not.toHaveBeenCalled()
    expect(getTokens()).toEqual({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })
})
