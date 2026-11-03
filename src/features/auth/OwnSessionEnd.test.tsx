import { useState } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { subscribeToApiUnavailable } from '../../lib/api/api-events'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/use-auth'
import {
  clearTokens,
  readEndReason,
  saveTokens,
  takeSessionEndNotices,
  withAuthLock,
} from './storage/token-store'
import { getTokens } from '../../test/stored-tokens'
import { SessionGoneError, apiRequest } from '../../lib/api/api-client'
import { PASSWORD_MESSAGES } from './password-rules'
import { updateUser } from '../users/api/users-api'
import { SESSION_REFUSAL_CODES } from './session-refusal'

/** Access token legível de `sub`; `iat` distingue um par do outro. */
function accessToken(iat: number, sub = 'user-123', exp = 9999999999) {
  return `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
    JSON.stringify({
      sub,
      tenant: 'gav',
      establishmentId: null,
      permissions: [],
      tokenVersion: 0,
      iat,
      exp,
    }),
  ).replace(/=+$/, '')}.signature`
}

const OLD_ACCESS = accessToken(1785443691)
const NEW_ACCESS = accessToken(1785443999)
const OTHER_ACCOUNT = accessToken(1785443691, 'user-999')
const EXPIRED_ACCESS = accessToken(1000, 'user-123', 2000)

/** 401 com o corpo dado (os de `refuseSession`, com `code`, ou outro). */
const unauthorized = (message: string, code?: string) => () =>
  HttpResponse.json(
    { statusCode: 401, message, error: 'Unauthorized', ...(code && { code }) },
    { status: 401 },
  )
const revoked = unauthorized('Token has been revoked', SESSION_REFUSAL_CODES.revoked)
const noLongerValid = unauthorized('Token is no longer valid', SESSION_REFUSAL_CODES.inactive)
/** O texto de `refuseSession` sem o `code` (API sem a #371): não é prova. */
const revokedWithoutCode = unauthorized('Token has been revoked')
/** 401 sem prova de revogação: o access token pode só ter vencido. */
const plain401 = unauthorized('Unauthorized')
const jwtExpired = unauthorized('jwt expired')

/**
 * Um handler que segura a resposta até o teste soltar. `started` resolve
 * quando o handler COMEÇA (o pedido chegou), para o teste agir no momento
 * certo sem esperas fixas; o `afterEach` solta o que ficou preso.
 */
/**
 * Um `navigator.locks` de teste (o jsdom não tem Web Locks): a trava roda
 * pelo MESMO caminho do navegador, uma de cada vez. Cada teste ganha um
 * gerenciador novo — uma escrita presa segurando a trava do teste anterior
 * não faz os seguintes esperarem —, sem gancho de teste no `token-store`.
 */
function installLockManager() {
  let queue: Promise<unknown> = Promise.resolve()
  const request = (_name: string, callback: () => Promise<unknown>) => {
    const result = queue.then(callback, callback)
    queue = result.catch(() => undefined)
    return result
  }
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
}

const pendingGates = new Set<() => void>()
function gate() {
  let markStarted: () => void = () => {}
  let release: () => void = () => {}
  const started = new Promise<void>((resolve) => {
    markStarted = resolve
  })
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  pendingGates.add(release)
  return {
    started,
    release: () => {
      pendingGates.delete(release)
      release()
    },
    hold: async () => {
      markStarted()
      await released
    },
  }
}

let patchAuth: string | null = null
/** O que o `/auth/me` responde DEPOIS da entrada (a sondagem). */
let probe: () => Response | Promise<Response> = () =>
  HttpResponse.json({ id: 'user-123', permissions: [] })
let meCalls = 0
const refresh = vi.fn<() => Response | Promise<Response>>(() => revoked())

const server = setupServer(
  http.get('*/auth/me', () => {
    meCalls += 1
    // A primeira chamada é a da entrada (restauração): sessão viva.
    return meCalls === 1
      ? HttpResponse.json({
          id: 'user-123',
          name: 'Nome antigo',
          login: 'eu@gav.com.br',
          email: 'eu@gav.com.br',
          permissions: [],
        })
      : probe()
  }),
  http.post('*/auth/refresh', () => refresh()),
  // Login de outra conta marcada para trocar a senha: só a sessão restrita.
  http.post('*/auth/login', () =>
    HttpResponse.json({
      mustChangePassword: true,
      reason: 'TEMPORARY_PASSWORD',
      passwordChangeToken: 'restrito',
    }),
  ),
  http.patch('*/users/user-123', ({ request }) => {
    patchAuth = request.headers.get('Authorization')
    return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br' })
  }),
)

beforeAll(() => {
  installLockManager()
  server.listen({ onUnhandledRequest: 'bypass' })
})
/**
 * As escritas próprias (e trocas de senha) que o `Probe` disparou. Soltar o
 * handler preso não basta: a escrita segue (sondagem, refresh, limpeza do
 * par) depois que o teste acabou. O `afterEach` espera todas terminarem
 * ANTES de resetar a trava e o storage — senão ela grava ou limpa por cima
 * do teste seguinte.
 */
const inflight = new Set<Promise<unknown>>()
function track<T>(promise: Promise<T>): Promise<T> {
  inflight.add(promise)
  return promise
}

afterEach(async () => {
  // Solta o que ficou preso e espera o que estava em voo terminar — com
  // teto: uma escrita que não termina nunca não pode prender o arquivo.
  for (const release of pendingGates) release()
  pendingGates.clear()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.allSettled([...inflight]),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 2_000)
      }),
    ])
  } finally {
    clearTimeout(timer)
    inflight.clear()
    // A tela sai ANTES de o storage ser limpo (nenhum evento de fim de
    // sessão chega a um provider ainda montado), e a trava sempre é solta.
    cleanup()
    installLockManager()
    server.resetHandlers()
    localStorage.clear()
    patchAuth = null
    meCalls = 0
    probe = () => HttpResponse.json({ id: 'user-123', permissions: [] })
    refresh.mockReset()
    refresh.mockImplementation(() => revoked())
  }
})
afterAll(() => {
  server.close()
  Reflect.deleteProperty(navigator, 'locks')
})

function Probe() {
  const auth = useAuth()
  const [outcome, setOutcome] = useState('')
  const settle = (promise: Promise<{ sessionEnded: boolean }>) =>
    track(promise).then(
      (result) => setOutcome(result.sessionEnded ? 'encerrada' : 'segue'),
      (error: unknown) => setOutcome(error instanceof Error ? error.name : String(error)),
    )
  const run = (input: Parameters<typeof updateUser>[1]) =>
    settle(
      auth.writeOwnAccount((lock) => updateUser('user-123', input, lock), {
        deactivates: input.active === false,
      }),
    )
  return (
    <div>
      <div data-testid="status">{auth.isAuthenticated ? 'auth' : 'guest'}</div>
      <div data-testid="notice">{auth.sessionNotice ?? ''}</div>
      <div data-testid="outcome">{outcome}</div>
      <div data-testid="name">{auth.user?.name ?? '-'}</div>
      <div data-testid="pending">{auth.pendingPasswordChange?.reason ?? 'none'}</div>
      <div data-testid="login-error">{auth.loginError ?? ''}</div>
      <button
        onClick={() =>
          void auth.login({ email: 'outra@example.com', password: 'temp-1234' }).catch(() => {})
        }
      >
        entrar como outra conta
      </button>
      <button
        onClick={() =>
          // O e-mail da conta da tela, com espaços nas pontas (autopreenchimento).
          void auth.login({ email: ' eu@gav.com.br ', password: 'senha-123' }).catch(() => {})
        }
      >
        entrar de novo como eu
      </button>
      <button
        onClick={() =>
          // Só a caixa difere: PP-250, o e-mail casa sem caixa — a mesma conta.
          void auth.login({ email: 'EU@gav.com.br', password: 'senha-antiga' }).catch(() => {})
        }
      >
        entrar com o login em maiúsculas
      </button>
      <button onClick={() => void run({ active: false })}>desativar a mim</button>
      <button onClick={() => void run({ pagana: false })}>tirar pagana</button>
      <button onClick={() => void run({ establishmentId: null })}>ir para a central</button>
      <button onClick={() => void run({ name: 'Nome novo' })}>renomear</button>
      <button
        onClick={() =>
          void settle(
            auth.writeOwnAccount(
              async () => {
                throw new TypeError('bug no cliente')
              },
              { deactivates: false },
            ),
          )
        }
      >
        escrita com bug
      </button>
      <button onClick={auth.logout}>sair da sessão</button>
      <button
        onClick={() =>
          void track(
            auth.changeOwnPassword({
              currentPassword: 'atual-123',
              newPassword: 'nova-senha-2',
              confirmPassword: 'nova-senha-2',
            }),
          ).then(
            () => setOutcome('senha ok'),
            (error: unknown) => setOutcome(error instanceof Error ? error.name : String(error)),
          )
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

async function outcomeIs(text: string) {
  await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent(text))
}

function expectEnded(reason: string, notice: string) {
  expect(getTokens()).toBeNull()
  expect(readEndReason()).toBe(reason)
  expect(screen.getByTestId('status')).toHaveTextContent('guest')
  expect(screen.getByTestId('notice')).toHaveTextContent(notice)
}

function expectKept(tokens = { accessToken: OLD_ACCESS, refreshToken: 'r1' }) {
  expect(getTokens()).toEqual(tokens)
  expect(screen.getByTestId('status')).toHaveTextContent('auth')
  expect(screen.getByTestId('notice')).toHaveTextContent('')
}

describe('AuthProvider — escrita da própria conta (PP-203)', () => {
  it.each([
    ['tirar pagana', revoked, 'access_changed', PASSWORD_MESSAGES.accessChanged],
    // `establishmentId: null` (ir para a GAV central) também move o estabelecimento.
    ['ir para a central', revoked, 'access_changed', PASSWORD_MESSAGES.accessChanged],
    // O `code` sozinho não rotula: quem diz "desativada" é o PATCH ter
    // mandado `active: false`.
    ['tirar pagana', noLongerValid, 'access_changed', PASSWORD_MESSAGES.accessChanged],
  ] as const)(
    '"%s" aceito e sondagem 401 com prova de revogação: encerra sem refresh, com o rótulo da escrita',
    async (label, probeRefusal, reason, notice) => {
      probe = probeRefusal
      await renderSignedIn()
      await click(label)

      await outcomeIs('encerrada')
      expect(patchAuth).toBe(`Bearer ${OLD_ACCESS}`)
      expect(refresh).not.toHaveBeenCalled()
      expectEnded(reason, notice)
    },
  )

  it.each([
    ['erro de rede', () => HttpResponse.error()],
    ['200', () => HttpResponse.json({ id: 'user-123', permissions: [] })],
  ])(
    'PATCH com active: false ACEITO: encerra direto com deactivated, sem sondar (sondagem que daria %s)',
    async (_label, probeResponse) => {
      probe = probeResponse
      await renderSignedIn()
      await click('desativar a mim')

      await outcomeIs('encerrada')
      // Só a chamada da entrada: o 2xx do PATCH já provou a conta inativa.
      expect(meCalls).toBe(1)
      expect(refresh).not.toHaveBeenCalled()
      expectEnded('deactivated', PASSWORD_MESSAGES.ownAccountDeactivated)
    },
  )

  it('sondagem 401 com o texto de refuseSession mas sem `code` (API sem a #371): não é prova — o refresh decide', async () => {
    refresh.mockImplementation(() =>
      HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r2' }),
    )
    server.use(
      http.get('*/auth/me', ({ request }) => {
        meCalls += 1
        if (meCalls === 1) {
          return HttpResponse.json({ id: 'user-123', name: 'Nome antigo', permissions: [] })
        }
        return request.headers.get('Authorization') === `Bearer ${NEW_ACCESS}`
          ? HttpResponse.json({ id: 'user-123', permissions: [] })
          : revokedWithoutCode()
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('segue')
    expect(refresh).toHaveBeenCalledTimes(1)
    expectKept({ accessToken: NEW_ACCESS, refreshToken: 'r2' })
  })

  it('revogação provada pela sondagem encerra mesmo com o refresh fora do ar (ele nem é tentado)', async () => {
    probe = revoked
    refresh.mockImplementation(() => HttpResponse.error())
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('encerrada')
    expect(refresh).not.toHaveBeenCalled()
    expectEnded('access_changed', PASSWORD_MESSAGES.accessChanged)
  })

  it('sondagem 401 sem prova (token só vencido): UM refresh, sondagem de novo e a sessão segue', async () => {
    refresh.mockImplementation(() =>
      HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r2' }),
    )
    server.use(
      http.get('*/auth/me', ({ request }) => {
        meCalls += 1
        if (meCalls === 1) {
          return HttpResponse.json({ id: 'user-123', name: 'Nome antigo', permissions: [] })
        }
        return request.headers.get('Authorization') === `Bearer ${NEW_ACCESS}`
          ? HttpResponse.json({ id: 'user-123', name: 'Nome novo', permissions: [] })
          : plain401()
      }),
    )
    await renderSignedIn()
    await click('renomear')

    await outcomeIs('segue')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('name')).toHaveTextContent('Nome novo')
    expectKept({ accessToken: NEW_ACCESS, refreshToken: 'r2' })
  })

  it('refresh aceito e a segunda sondagem ainda 401 sem prova: nada provado — o par novo fica e a sessão segue', async () => {
    probe = plain401
    refresh.mockImplementation(() =>
      HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r2' }),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('segue')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(meCalls).toBe(3)
    expectKept({ accessToken: NEW_ACCESS, refreshToken: 'r2' })
  })

  it('sondagem 401 sem prova e refresh recusado com prova: rótulo da escrita (access_changed)', async () => {
    probe = plain401
    refresh.mockImplementation(() => noLongerValid())
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('encerrada')
    expect(refresh).toHaveBeenCalledTimes(1)
    expectEnded('access_changed', PASSWORD_MESSAGES.accessChanged)
  })

  it('PATCH aceito, sondagem 401 sem prova e refresh recusado sem prova (sessão só vencida): o aviso diz que a alteração foi salva', async () => {
    probe = plain401
    refresh.mockImplementation(() => jwtExpired())
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('encerrada')
    // As outras abas leem o motivo de sempre ("expirou"); esta, que salvou,
    // sabe que a alteração valeu.
    expectEnded('expired', PASSWORD_MESSAGES.savedButSessionExpired)
  })

  it.each([
    ['erro de rede', () => HttpResponse.error()],
    ['503', () => new HttpResponse(null, { status: 503 })],
  ])(
    'sondagem 401 sem prova e refresh sem resposta (%s): não encerra nem sobe o aviso de "API fora do ar"',
    async (_label, refreshResponse) => {
      const unavailable = vi.fn()
      onTestFinished(subscribeToApiUnavailable(unavailable))
      probe = plain401
      refresh.mockImplementation(refreshResponse)
      await renderSignedIn()
      await click('tirar pagana')

      await outcomeIs('segue')
      expect(refresh).toHaveBeenCalledTimes(1)
      expectKept()
      expect(unavailable).not.toHaveBeenCalled()
    },
  )

  it('sondagem 401 sem prova e refresh com 200 ilegível: fim (o refresh token de uso único já foi gasto) — "alteração salva" e o par sai', async () => {
    probe = plain401
    refresh.mockImplementation(() => HttpResponse.json({ inesperado: true }))
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('encerrada')
    expect(refresh).toHaveBeenCalledTimes(1)
    expectEnded('expired', PASSWORD_MESSAGES.savedButSessionExpired)
  })

  it('sondagem 200: a sessão segue, o par fica e o perfil da tela é atualizado', async () => {
    probe = () => HttpResponse.json({ id: 'user-123', name: 'Nome novo', permissions: [] })
    await renderSignedIn()
    await click('renomear')

    await outcomeIs('segue')
    expect(screen.getByTestId('name')).toHaveTextContent('Nome novo')
    expect(refresh).not.toHaveBeenCalled()
    expectKept()
  })

  it('sondagem com erro de rede: não encerra (a próxima requisição decide)', async () => {
    probe = () => HttpResponse.error()
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('segue')
    expectKept()
  })

  it('requisição que leva 401 (token revogado) durante o PATCH espera por ele e desiste sem refresh nem "sessão expirou"', async () => {
    const patch = gate()
    probe = revoked
    server.use(
      http.patch('*/users/user-123', async () => {
        await patch.hold()
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', pagana: false })
      }),
      // PP-180: depois do commit, o access token antigo leva 401 na hora.
      http.get('*/vouchers', revoked),
    )
    await renderSignedIn()
    await click('tirar pagana')
    await patch.started
    let failure: unknown
    const request = track(apiRequest('/vouchers')).catch((error: unknown) => {
      failure = error
    })
    // A requisição está à espera do PATCH (trava de credencial): nada renovado.
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    expect(refresh).not.toHaveBeenCalled()

    await act(async () => {
      patch.release()
      await request
    })
    expect(failure).toBeInstanceOf(SessionGoneError)
    expect(refresh).not.toHaveBeenCalled()
    expectEnded('access_changed', PASSWORD_MESSAGES.accessChanged)
  })

  it.each([
    ['erro de rede', () => HttpResponse.error()],
    ['503', () => new HttpResponse(null, { status: 503 })],
  ])(
    'PATCH sem resposta (%s) e revogação provada: a alteração pode ter valido — motivo cauteloso',
    async (_label, patchResponse) => {
      server.use(http.patch('*/users/user-123', patchResponse))
      probe = revoked
      await renderSignedIn()
      await click('tirar pagana')

      await outcomeIs('SessionEndedError')
      expectEnded('access_may_have_changed', PASSWORD_MESSAGES.accessMayHaveChanged)
    },
  )

  it('PATCH sem resposta que mandava active: false e revogação provada: deactivated', async () => {
    server.use(http.patch('*/users/user-123', () => HttpResponse.error()))
    probe = noLongerValid
    await renderSignedIn()
    await click('desativar a mim')

    await outcomeIs('SessionEndedError')
    expectEnded('deactivated', PASSWORD_MESSAGES.ownAccountDeactivated)
  })

  it('PATCH sem resposta que mandava active: false e prova "revoked": a conta segue ativa — cauteloso', async () => {
    server.use(http.patch('*/users/user-123', () => HttpResponse.error()))
    probe = revoked
    await renderSignedIn()
    await click('desativar a mim')

    await outcomeIs('SessionEndedError')
    expectEnded('access_may_have_changed', PASSWORD_MESSAGES.accessMayHaveChanged)
  })

  it('PATCH sem resposta e recusa sem prova no refresh: "expirou"', async () => {
    server.use(http.patch('*/users/user-123', () => HttpResponse.error()))
    probe = plain401
    refresh.mockImplementation(() => jwtExpired())
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('SessionEndedError')
    expectEnded('expired', PASSWORD_MESSAGES.sessionExpired)
  })

  it('PATCH sem resposta e sondagem 200: o erro volta como veio, a sessão segue e o perfil é atualizado', async () => {
    server.use(http.patch('*/users/user-123', () => HttpResponse.error()))
    probe = () => HttpResponse.json({ id: 'user-123', name: 'Nome novo', permissions: [] })
    await renderSignedIn()
    await click('tirar pagana')

    // O erro de rede da hierarquia centralizada (`NetworkError extends ApiError`).
    await outcomeIs('NetworkError')
    expect(meCalls).toBe(2)
    expect(screen.getByTestId('name')).toHaveTextContent('Nome novo')
    expectKept()
  })

  it('PATCH com 200 de corpo ilegível (proxy) e revogação provada: conta como resposta perdida — motivo cauteloso', async () => {
    server.use(
      http.patch(
        '*/users/user-123',
        () =>
          new HttpResponse('<html>gateway</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      ),
    )
    probe = revoked
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('SessionEndedError')
    expectEnded('access_may_have_changed', PASSWORD_MESSAGES.accessMayHaveChanged)
  })

  it('PATCH recusado (400): não sonda, a sessão segue e o erro volta como veio', async () => {
    server.use(
      http.patch('*/users/user-123', () =>
        HttpResponse.json({ statusCode: 400, message: 'bad' }, { status: 400 }),
      ),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('ApiError')
    expect(meCalls).toBe(1)
    expectKept()
  })

  it('erro que não é resposta HTTP (bug no cliente): volta como veio, sem sondagem', async () => {
    await renderSignedIn()
    await click('escrita com bug')

    await outcomeIs('TypeError')
    expect(meCalls).toBe(1)
    expectKept()
  })

  it('PATCH com a sessão já revogada antes dele (401 `SESSION_REVOKED`): SessionEndedError e o aviso neutro de sessão revogada, sem refresh (PP-295)', async () => {
    server.use(http.patch('*/users/user-123', revoked))
    await renderSignedIn()
    await click('desativar a mim')

    await outcomeIs('SessionEndedError')
    expectEnded('session_revoked', PASSWORD_MESSAGES.sessionRevoked)
  })

  it.each([
    ['SESSION_REVOKED', revoked, 'session_revoked', PASSWORD_MESSAGES.sessionRevoked],
    ['sem `code`', plain401, 'expired', PASSWORD_MESSAGES.sessionExpired],
  ])(
    'abrir com access token vencido e refresh recusado (%s): o login mostra o motivo gravado (PP-295)',
    async (_label, response, reason, notice) => {
      refresh.mockImplementation(response)
      saveTokens({ accessToken: EXPIRED_ACCESS, refreshToken: 'r1' })
      render(
        <AuthProvider>
          <Probe />
        </AuthProvider>,
      )
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('guest'))
      expect(refresh).toHaveBeenCalledTimes(1)
      expectEnded(reason, notice)
    },
  )

  it('"Sair" com o PATCH em voo: não sonda e o fim fica silencioso', async () => {
    const patch = gate()
    server.use(
      http.patch('*/users/user-123', async () => {
        await patch.hold()
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', active: false })
      }),
    )
    await renderSignedIn()
    await click('desativar a mim')
    await patch.started
    await click('sair da sessão')
    patch.release()

    await outcomeIs('encerrada')
    expect(meCalls).toBe(1)
    expectEnded('logout', '')
  })

  it('A salva a própria conta, sai e B entra caindo na troca obrigatória: o PATCH de A volta sem resetar a tela de B', async () => {
    const patch = gate()
    server.use(
      http.patch('*/users/user-123', async () => {
        await patch.hold()
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br', pagana: false })
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')
    await patch.started
    await click('sair da sessão')
    await click('entrar como outra conta')
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    patch.release()

    await outcomeIs('encerrada')
    // A tela de troca de B continua: nada resetado, nenhum aviso de A.
    expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(meCalls).toBe(1)
  })

  it('A salva a própria conta, sai, B cai na troca obrigatória e o PATCH de A volta 401 (token vencido): a tela de B continua', async () => {
    const patch = gate()
    server.use(
      http.patch('*/users/user-123', async () => {
        await patch.hold()
        return plain401()
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')
    await patch.started
    await click('sair da sessão')
    await click('entrar como outra conta')
    await waitFor(() =>
      expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD'),
    )
    patch.release()

    await outcomeIs('SessionEndedError')
    // O fim anunciado pela requisição velha não derruba a entrada nova.
    expect(screen.getByTestId('pending')).toHaveTextContent('TEMPORARY_PASSWORD')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('A troca a senha, sai, B começa a entrar e a troca de A é aceita: o aviso de A não aparece nem fica para B', async () => {
    const change = gate()
    const signIn = gate()
    server.use(
      http.post('*/auth/change-password', async () => {
        await change.hold()
        return HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' })
      }),
      http.post('*/auth/login', async () => {
        await signIn.hold()
        return HttpResponse.json(
          { statusCode: 401, message: 'Credenciais inválidas' },
          { status: 401 },
        )
      }),
    )
    await renderSignedIn()
    await click('trocar propria')
    await change.started
    await click('sair da sessão')
    await click('entrar como outra conta')
    await signIn.started
    change.release()

    // A troca foi aceita depois do "Sair", com o login de B em andamento.
    await outcomeIs('SessionEndedError')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    signIn.release()
    await waitFor(() => expect(screen.getByTestId('login-error')).not.toHaveTextContent(''))
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(getTokens()).toBeNull()
  })

  function holdChangeAndLogin(loginResponse: () => Response) {
    const change = gate()
    const signIn = gate()
    server.use(
      http.post('*/auth/change-password', async () => {
        await change.hold()
        return HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' })
      }),
      http.post('*/auth/login', async () => {
        await signIn.hold()
        return loginResponse()
      }),
    )
    return { change, signIn }
  }
  const badCredentials = () =>
    HttpResponse.json({ statusCode: 401, message: 'Credenciais inválidas' }, { status: 401 })

  it('A troca a senha, sai e tenta entrar com o MESMO login (espaços nas pontas) enquanto a troca é aceita: o aviso "já foi alterada" aparece', async () => {
    const { change, signIn } = holdChangeAndLogin(badCredentials)
    await renderSignedIn()
    await click('trocar propria')
    await change.started
    await click('sair da sessão')
    await click('entrar de novo como eu')
    await signIn.started
    change.release()

    // O login em andamento é da MESMA conta (o e-mail, sem as pontas).
    await outcomeIs('SessionEndedError')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    signIn.release()
    await waitFor(() => expect(screen.getByTestId('login-error')).not.toHaveTextContent(''))
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
  })

  it('login em andamento que só difere na caixa: é a MESMA conta (PP-250, o e-mail casa sem caixa) — o aviso "já foi alterada" aparece', async () => {
    // A API acha a conta por `lower(email) = lower(trim(valor))`.
    const { change, signIn } = holdChangeAndLogin(badCredentials)
    await renderSignedIn()
    await click('trocar propria')
    await change.started
    await click('sair da sessão')
    await click('entrar com o login em maiúsculas')
    await signIn.started
    change.release()

    await outcomeIs('SessionEndedError')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
    signIn.release()
    await waitFor(() => expect(screen.getByTestId('login-error')).not.toHaveTextContent(''))
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)
  })

  it('A troca a senha, sai e entra de novo como A enquanto a troca é aceita: depois de entrar não sobra aviso velho', async () => {
    const { change, signIn } = holdChangeAndLogin(() =>
      HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r-login' }),
    )
    await renderSignedIn()
    await click('trocar propria')
    await change.started
    await click('sair da sessão')
    await click('entrar de novo como eu')
    await signIn.started
    change.release()
    await outcomeIs('SessionEndedError')
    // Na tela de login, o aviso da troca vale.
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.alreadyChanged)

    signIn.release()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('auth'))
    // Entrou: o aviso velho não fica para a sessão nova…
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    // …nem reaparece num reset seguinte sem aviso.
    await click('sair da sessão')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent('')
  })

  it('"Sair" com o PATCH em voo e resposta perdida: fim silencioso, sem sondagem', async () => {
    const patch = gate()
    server.use(
      http.patch('*/users/user-123', async () => {
        await patch.hold()
        return HttpResponse.error()
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')
    await patch.started
    await click('sair da sessão')
    patch.release()

    await outcomeIs('SessionEndedError')
    expect(meCalls).toBe(1)
    expectEnded('logout', '')
  })

  it('"Sair" durante a sondagem: a sessão acaba em silêncio, sem seguir como viva', async () => {
    const me = gate()
    probe = async () => {
      await me.hold()
      return HttpResponse.json({ id: 'user-123', name: 'Nome novo', permissions: [] })
    }
    await renderSignedIn()
    await click('renomear')
    await me.started
    await click('sair da sessão')
    me.release()

    await outcomeIs('encerrada')
    expect(screen.getByTestId('name')).toHaveTextContent('-')
    expectEnded('logout', '')
  })

  it('"Sair" durante o refresh da sondagem: o par renovado NÃO é gravado', async () => {
    const renewal = gate()
    probe = plain401
    refresh.mockImplementation(async () => {
      await renewal.hold()
      return HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r2' })
    })
    await renderSignedIn()
    await click('renomear')
    await renewal.started
    await click('sair da sessão')
    renewal.release()

    await outcomeIs('encerrada')
    // Nenhuma sessão ressuscitada pelo refresh que chegou depois do "Sair".
    expectEnded('logout', '')
  })

  it('outra aba sai e entra como OUTRA conta entre a sondagem e o refresh (sem Web Locks): o par dela não é gravado nem o perfil dela aplicado', async () => {
    probe = () => {
      // A primeira sondagem leva 401 sem prova; enquanto isso, outra aba
      // (sem Web Locks, fora da trava) sai e entra como user-999.
      clearTokens('logout')
      saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-da-outra-conta' })
      return plain401()
    }
    refresh.mockImplementation(() =>
      HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r2' }),
    )
    await renderSignedIn()
    await click('renomear')

    await outcomeIs('encerrada')
    // O refresh token da outra conta não foi gasto, nem o par dela trocado.
    expect(refresh).not.toHaveBeenCalled()
    expect(meCalls).toBe(2)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-da-outra-conta' })
    expect(screen.getByTestId('name')).toHaveTextContent('-')
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it('par da MESMA conta trocado no meio do PATCH (outra aba sem Web Locks) e revogação provada: não é o desta trava — fica, e a aba segue com ele', async () => {
    probe = revoked
    server.use(
      http.patch('*/users/user-123', () => {
        saveTokens({ accessToken: NEW_ACCESS, refreshToken: 'r-outra-aba' })
        return HttpResponse.json({ id: 'user-123', login: 'eu@gav.com.br' })
      }),
    )
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('segue')
    // O fluxo comum decide: se este par também estiver revogado, o próximo
    // refresh é recusado e aparece "expirou".
    expectKept({ accessToken: NEW_ACCESS, refreshToken: 'r-outra-aba' })
  })

  it('a aba B sai e entra de novo na MESMA conta durante a sondagem (sem Web Locks): a aba A adota o par de B e segue, sem aviso', async () => {
    const freshLogin = accessToken(Math.floor(Date.now() / 1000) + 60)
    probe = () => {
      clearTokens('logout')
      saveTokens({ accessToken: freshLogin, refreshToken: 'r-login-novo' })
      return revoked()
    }
    await renderSignedIn()
    await click('tirar pagana')

    await outcomeIs('segue')
    expect(readEndReason()).toBeNull()
    expectKept({ accessToken: freshLogin, refreshToken: 'r-login-novo' })
  })

  it('OUTRA conta entrou em outra aba antes de o evento storage chegar aqui: o PATCH não sai e o login explica', async () => {
    await renderSignedIn()
    // A aba B entrou como user-999; esta aba ainda mostra user-123.
    saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    await click('tirar pagana')

    await outcomeIs('SessionEndedError')
    expect(patchAuth).toBeNull()
    expect(meCalls).toBe(1)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.otherAccountSignedIn)
  })

  it('OUTRA conta entra (com o evento storage) DEPOIS do clique e ANTES de a trava ser concedida: o PATCH não sai', async () => {
    await renderSignedIn()
    // Outra operação segura a trava (sem Web Locks: a fila local da aba).
    const held = gate()
    const holder = track(withAuthLock(() => held.hold()))
    await held.started
    await click('tirar pagana')
    // A escrita está na fila da trava; a aba B entra como user-999 e o
    // `storage` chega aqui antes de a trava ser concedida.
    saveTokens({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
    await act(async () => {
      held.release()
      await holder
    })

    await outcomeIs('SessionEndedError')
    expect(patchAuth).toBeNull()
    expect(meCalls).toBe(1)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    expect(screen.getByTestId('notice')).toHaveTextContent(PASSWORD_MESSAGES.otherAccountSignedIn)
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

    await outcomeIs('encerrada')
    expect(meCalls).toBe(1)
    expect(getTokens()).toEqual({ accessToken: OTHER_ACCOUNT, refreshToken: 'r-outra-conta' })
    expect(readEndReason()).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('guest')
  })

  it.each([
    ['access_changed', PASSWORD_MESSAGES.accessChanged],
    ['deactivated', PASSWORD_MESSAGES.ownAccountDeactivated],
    // Resposta perdida: a segunda aba mostra o mesmo aviso cauteloso.
    ['access_may_have_changed', PASSWORD_MESSAGES.accessMayHaveChanged],
    // PP-250: a outra aba confirmou a troca de e-mail (/validar-email).
    ['email_changed', PASSWORD_MESSAGES.emailChanged],
    // PP-250: a outra aba viu a sessão revogada com troca pendente, sem prova.
    ['email_change_unconfirmed', PASSWORD_MESSAGES.emailChangeUnconfirmed],
    // PP-295: a outra aba viu SESSION_REVOKED sem escrita própria.
    ['session_revoked', PASSWORD_MESSAGES.sessionRevoked],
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
    const vouchers = gate()
    const sentWith: (string | null)[] = []
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' }),
      ),
      http.get('*/vouchers', async ({ request }) => {
        const auth = request.headers.get('Authorization')
        sentWith.push(auth)
        if (auth === `Bearer ${NEW_ACCESS}`) return HttpResponse.json({ items: [] })
        // Saiu com o par antigo; a resposta só chega depois que a troca
        // subiu o `tokenVersion` — e o guard (PP-180) recusa na hora.
        await vouchers.hold()
        return revoked()
      }),
    )
    await renderSignedIn()
    let result: unknown
    const request = track(apiRequest('/vouchers')).then((value) => {
      result = value
    })
    await vouchers.started
    await click('trocar propria')
    await outcomeIs('senha ok')

    await act(async () => {
      vouchers.release()
      await request
    })
    expect(result).toEqual({ items: [] })
    expect(sentWith).toEqual([`Bearer ${OLD_ACCESS}`, `Bearer ${NEW_ACCESS}`])
    expect(refresh).not.toHaveBeenCalled()
    expectKept({ accessToken: NEW_ACCESS, refreshToken: 'r-novo' })
  })
})

describe('AuthProvider — fila de avisos do /login (PP-556)', () => {
  const queued = () => takeSessionEndNotices().map((n) => `${n.title} | ${n.message}`)

  it('refresh recusado: "Sessão encerrada" com "Sua sessão expirou"', async () => {
    refresh.mockImplementation(jwtExpired)
    server.use(http.get('*/vouchers', plain401))
    await renderSignedIn()
    await act(async () => {
      await track(apiRequest('/vouchers')).catch(() => {})
    })

    expectEnded('expired', PASSWORD_MESSAGES.sessionExpired)
    expect(queued()).toEqual(['Sessão encerrada | Sua sessão expirou. Entre novamente.'])
  })

  it('troca de senha aceita que revogou a sessão (par devolvido inútil): "Senha alterada"', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'ilegivel', refreshToken: 'r-novo' }),
      ),
    )
    await renderSignedIn()
    await click('trocar propria')

    await outcomeIs('PasswordAlreadyChangedError')
    expectEnded('password_changed', PASSWORD_MESSAGES.alreadyChanged)
    expect(queued()).toEqual([`Senha alterada | ${PASSWORD_MESSAGES.alreadyChanged}`])
  })

  it('SESSION_REVOKED numa requisição: "Sessão encerrada" com o aviso neutro', async () => {
    server.use(http.get('*/vouchers', revoked))
    await renderSignedIn()
    await act(async () => {
      await track(apiRequest('/vouchers')).catch(() => {})
    })

    expectEnded('session_revoked', PASSWORD_MESSAGES.sessionRevoked)
    expect(queued()).toEqual([`Sessão encerrada | ${PASSWORD_MESSAGES.sessionRevoked}`])
  })

  it('logout voluntário: nenhum aviso', async () => {
    await renderSignedIn()
    await click('sair da sessão')

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('guest'))
    expect(screen.getByTestId('notice')).toHaveTextContent('')
    expect(takeSessionEndNotices()).toEqual([])
  })

  it('dois fins seguidos (conta desativada, depois senha alterada): dois avisos na fila', async () => {
    await renderSignedIn()
    await click('desativar a mim')
    await outcomeIs('encerrada')
    cleanup()

    // Entra de novo e o segundo fim chega antes de o login mostrar o primeiro.
    meCalls = 0
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'ilegivel', refreshToken: 'r-novo' }),
      ),
    )
    await renderSignedIn()
    await click('trocar propria')
    await outcomeIs('PasswordAlreadyChangedError')

    expect(queued()).toEqual([
      `Sessão encerrada | ${PASSWORD_MESSAGES.ownAccountDeactivated}`,
      `Senha alterada | ${PASSWORD_MESSAGES.alreadyChanged}`,
    ])
  })
})
