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

// Access token legível de OUTRA conta.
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

let patchAuth: string | null = null
/** O que o `/auth/me` responde DEPOIS da entrada (a sondagem). */
let probe: () => Response = () => HttpResponse.json({ id: 'user-123', permissions: [] })
let meCalls = 0

const server = setupServer(
  http.get('*/auth/me', () => {
    meCalls += 1
    // A primeira chamada é a da entrada (restauração): sessão viva.
    return meCalls === 1
      ? HttpResponse.json({ id: 'user-123', name: 'Nome antigo', permissions: [] })
      : probe()
  }),
  http.patch('*/users/user-123', ({ request }) => {
    patchAuth = request.headers.get('Authorization')
    return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br' })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  localStorage.clear()
  patchAuth = null
  meCalls = 0
  probe = () => HttpResponse.json({ id: 'user-123', permissions: [] })
})
afterAll(() => server.close())

function Probe() {
  const auth = useAuth()
  const [outcome, setOutcome] = useState('')
  const run = (input: Parameters<typeof updateUser>[1]) =>
    auth
      .writeOwnAccount((lock) => updateUser('user-123', input, lock), {
        deactivates: input.active === false,
      })
      .then(
        (result) => setOutcome(result.sessionEnded ? 'encerrada' : 'segue'),
        (error: unknown) => setOutcome(error instanceof Error ? error.name : String(error)),
      )
  return (
    <div>
      <div data-testid="status">{auth.isAuthenticated ? 'auth' : 'guest'}</div>
      <div data-testid="notice">{auth.sessionNotice ?? ''}</div>
      <div data-testid="outcome">{outcome}</div>
      <div data-testid="name">{auth.user?.name ?? '-'}</div>
      <button onClick={() => void run({ active: false })}>desativar a mim</button>
      <button onClick={() => void run({ pagana: false })}>tirar pagana</button>
      <button onClick={() => void run({ establishmentId: null })}>ir para a central</button>
      <button onClick={() => void run({ name: 'Nome novo' })}>renomear</button>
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
  await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Nome antigo'))
}

async function click(label: string) {
  await act(async () => screen.getByText(label).click())
}

describe('AuthProvider — escrita da própria conta (PP-203)', () => {
  it.each([
    ['desativar a mim', 'deactivated', PASSWORD_MESSAGES.ownAccountDeactivated],
    ['tirar pagana', 'access_changed', PASSWORD_MESSAGES.accessChanged],
    // `establishmentId: null` (ir para a GAV central) também move o estabelecimento.
    ['ir para a central', 'access_changed', PASSWORD_MESSAGES.accessChanged],
  ] as const)(
    '"%s": PATCH aceito e sondagem 401 — encerra com o motivo %s e o aviso certo',
    async (label, reason, notice) => {
      probe = revoked
      await renderSignedIn()
      await click(label)

      await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('encerrada'))
      expect(patchAuth).toBe(`Bearer ${OLD_ACCESS}`)
      expect(getTokens()).toBeNull()
      expect(readEndReason()).toBe(reason)
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(screen.getByTestId('notice')).toHaveTextContent(notice)
    },
  )

  it('sondagem 200: a sessão segue, o par fica e o perfil da tela é atualizado', async () => {
    probe = () => HttpResponse.json({ id: 'user-123', name: 'Nome novo', permissions: [] })
    const refresh = vi.fn(revoked)
    server.use(http.post('*/auth/refresh', refresh))
    await renderSignedIn()
    await click('renomear')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('segue'))
    expect(screen.getByTestId('name')).toHaveTextContent('Nome novo')
    expect(getTokens()).toEqual({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sondagem com erro de rede: não encerra (a próxima requisição decide)', async () => {
    probe = () => HttpResponse.error()
    await renderSignedIn()
    await click('tirar pagana')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('segue'))
    expect(getTokens()).toEqual({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
  })

  it('requisição que leva 401 (token revogado) durante o PATCH espera por ele e desiste sem refresh nem "sessão expirou"', async () => {
    let releasePatch: () => void = () => {}
    const refresh = vi.fn(revoked)
    probe = revoked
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
    await click('tirar pagana')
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

  it.each([
    ['erro de rede', () => HttpResponse.error()],
    ['503', () => new HttpResponse(null, { status: 503 })],
  ])(
    'PATCH sem resposta (%s) e sondagem 401: a alteração pode ter valido — encerra e diz isso',
    async (_label, patchResponse) => {
      server.use(http.patch('*/users/user-123', patchResponse))
      probe = revoked
      await renderSignedIn()
      await click('desativar a mim')

      await waitFor(() =>
        expect(screen.getByTestId('outcome')).toHaveTextContent('SessionEndedError'),
      )
      expect(getTokens()).toBeNull()
      expect(readEndReason()).toBe('deactivated')
      expect(screen.getByTestId('status')).toHaveTextContent('guest')
      expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.accessMayHaveChanged)
    },
  )

  it('PATCH sem resposta e sondagem 200: o erro volta como veio e a sessão segue', async () => {
    server.use(http.patch('*/users/user-123', () => HttpResponse.error()))
    await renderSignedIn()
    await click('tirar pagana')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('ApiError'))
    expect(meCalls).toBe(2)
    expect(getTokens()).toEqual({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('PATCH recusado (400): não sonda, a sessão segue e o erro volta como veio', async () => {
    server.use(
      http.patch('*/users/user-123', () =>
        HttpResponse.json({ statusCode: 400, message: 'bad' }, { status: 400 }),
      ),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('ApiError'))
    expect(meCalls).toBe(1)
    expect(getTokens()).toEqual({ accessToken: OLD_ACCESS, refreshToken: 'r1' })
    expect(screen.getByTestId('status')).toHaveTextContent('auth')
  })

  it('PATCH com a sessão já revogada (401 e refresh recusado): SessionEndedError, aviso de sessão expirada', async () => {
    server.use(http.patch('*/users/user-123', revoked), http.post('*/auth/refresh', revoked))
    await renderSignedIn()
    await click('desativar a mim')

    await waitFor(() =>
      expect(screen.getByTestId('outcome')).toHaveTextContent('SessionEndedError'),
    )
    expect(getTokens()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.sessionExpired)
  })

  it('"Sair" com o PATCH em voo: não sonda e o fim fica silencioso', async () => {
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
    await click('desativar a mim')
    await click('sair da sessão')
    await act(async () => {
      releasePatch()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(meCalls).toBe(1)
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('logout')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('par da MESMA conta renovado no meio (outra aba sem Web Locks) e sondagem 401: ele morreu junto e sai também', async () => {
    probe = revoked
    server.use(
      http.patch('*/users/user-123', () => {
        saveTokens({ accessToken: NEW_ACCESS, refreshToken: 'r-outra-aba' })
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br' })
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('encerrada'))
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('access_changed')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.accessChanged)
  })

  it('OUTRA conta entrou no meio do PATCH: o par dela fica e não há sondagem', async () => {
    server.use(
      http.patch('*/users/user-123', () => {
        saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br' })
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('encerrada'))
    expect(meCalls).toBe(1)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    expect(readEndReason()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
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
