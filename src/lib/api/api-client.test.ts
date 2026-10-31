import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTH_SESSION_ENDED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  AUTH_SESSION_PASSWORD_CHANGED_EVENT,
  AUTH_SESSION_REVOKED_EVENT,
  SessionGoneError,
  DOWNLOAD_TIMEOUT_MS,
  apiRequest,
  downloadFile,
  expireIfStillMine,
  isRefreshRefusal,
  refreshAccessToken,
} from './api-client'
import { ApiError, NetworkError, UnreadableResponseError } from './api-error'
import { subscribeToApiUnavailable } from './api-events'
import {
  clearTokens,
  readEndReason,
  readSession,
  saveTokens,
  withAuthLock,
} from '../../features/auth/storage/token-store'
import { getTokens } from '../../test/stored-tokens'

// O token-store de verdade (localStorage do jsdom), com `clearTokens` espiado.
vi.mock('../../features/auth/storage/token-store', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../features/auth/storage/token-store')>()
  return { ...original, clearTokens: vi.fn(original.clearTokens) }
})

vi.mock('../../features/auth/storage/token-storage', () => ({
  readFreshTokens: (tokens: { accessToken?: unknown }) =>
    typeof tokens?.accessToken === 'string' ? { id: 'u' } : null,
  // Tokens de teste não são JWT: `outra:<id>` simula o access token de
  // outra conta; qualquer outro valor é do mesmo dono (`u`).
  // `ilegivel` simula um token sem `sub` legível.
  getUserFromToken: (token: string) =>
    token === 'ilegivel' ? null : { id: token.startsWith('outra:') ? token.slice(6) : 'u' },
}))

// O par guardado, como os testes o leem e gravam (cada gravação passa pelo
// store e sobe a `generation`, como faria outro caminho ou outra aba).
const storage = {
  get tokens() {
    return getTokens()
  },
  set tokens(tokens: { accessToken: string; refreshToken: string } | null) {
    if (tokens) {
      saveTokens(tokens)
      return
    }
    // Limpeza "de fora" (outra aba), sem passar pelo `clearTokens` espiado.
    localStorage.removeItem('pagana_access_token')
    localStorage.removeItem('pagana_refresh_token')
    const generation = Number(localStorage.getItem('pagana_auth_generation')) || 0
    localStorage.setItem('pagana_auth_generation', String(generation + 1))
  },
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

async function requestError(response: Response): Promise<ApiError> {
  vi.mocked(fetch).mockResolvedValueOnce(response)
  try {
    await apiRequest('/qualquer', { skipHealthNotification: true })
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('apiRequest deveria ter lançado ApiError')
}

// O que está em jogo: as páginas ramificam em `err.code` para escolher a
// mensagem (`BENEFIT_NOT_ELIGIBLE_FOR_KIND`, `STATEMENT_ILLEGAL_TRANSITION`…).
// Se o client não copiar o `code` do corpo para o `ApiError`, todo esse
// ramo é código morto e o operador cai no genérico — foi exatamente assim
// que a tela passou a exibir "A API respondeu com status 422" como descrição.
describe('apiRequest — erro coded do backend', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('carrega `code` e `serverMessage` de um corpo `ApiErrorDto` ({ code, message })', async () => {
    const error = await requestError(
      jsonResponse(422, {
        code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
        message: 'Benefit is not eligible for COMPANY',
      }),
    )

    expect(error.status).toBe(422)
    expect(error.code).toBe('BENEFIT_NOT_ELIGIBLE_FOR_KIND')
    expect(error.serverMessage).toBe('Benefit is not eligible for COMPANY')
  })

  it('carrega `serverMessage` do corpo padrão do Nest ({ statusCode, message, error }), sem `code`', async () => {
    const error = await requestError(
      jsonResponse(409, {
        statusCode: 409,
        message: 'Login "ana" is already taken',
        error: 'Conflict',
      }),
    )

    expect(error.status).toBe(409)
    expect(error.code).toBeUndefined()
    expect(error.serverMessage).toBe('Login "ana" is already taken')
  })

  it('junta a lista de mensagens do ValidationPipe (400 com `message: string[]`)', async () => {
    const error = await requestError(
      jsonResponse(400, {
        statusCode: 400,
        message: ['name should not be empty', 'kind must be one of COUPLE, COMPANY'],
        error: 'Bad Request',
      }),
    )

    expect(error.serverMessage).toBe(
      'name should not be empty; kind must be one of COUPLE, COMPANY',
    )
  })

  it('não inventa `code` nem `serverMessage` quando o corpo não é JSON', async () => {
    const error = await requestError(
      new Response('<html>Bad Gateway</html>', {
        status: 502,
        headers: { 'content-type': 'text/html' },
      }),
    )

    expect(error.status).toBe(502)
    expect(error.code).toBeUndefined()
    expect(error.serverMessage).toBeUndefined()
    expect(error.responseBody).toBe('<html>Bad Gateway</html>')
  })

  it('ignora um `code` que não seja string (corpo fora do contrato)', async () => {
    const error = await requestError(jsonResponse(422, { code: 42, message: 7 }))

    expect(error.code).toBeUndefined()
    expect(error.serverMessage).toBeUndefined()
  })

  it('popula ApiError.code a partir do corpo da resposta (camada 2 do dicionário)', async () => {
    const error = await requestError(
      jsonResponse(422, {
        code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
        message: 'Benefit is not eligible for beneficiary kind COMPANY',
      }),
    )

    expect(error.code).toBe('BENEFIT_NOT_ELIGIBLE_FOR_KIND')
  })
})

describe('apiRequest — normalização de falhas sem resposta HTTP e corpo não-JSON', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('converte rejeição do fetch em NetworkError com mensagem PT-BR', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    const error = await apiRequest('/statements', {
      op: 'statement.list',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(NetworkError)
    expect((error as NetworkError).message).toBe(
      'Sem conexão com a internet. Verifique sua rede e tente de novo.',
    )
    expect((error as NetworkError).technicalMessage).toContain('Failed to fetch')
  })

  /**
   * Antes da correção, `parseResponseBody` lançava `UnreadableResponseError`
   * para QUALQUER corpo não-JSON — inclusive numa resposta de erro — antes do
   * `!response.ok` rodar. Um 502 de balanceador com página HTML (o "caso
   * real" que este arquivo documenta) virava um erro relançado sem passar
   * por `reportApiUnavailable()`, e como `isReportedGlobally()` olha só pro
   * status (5xx ⇒ servidor), o toast também ficava mudo: falha
   * completamente silenciosa. Ver RC do PR #61.
   */
  it('502 com corpo HTML vira ApiError comum (não UnreadableResponseError) e aciona o aviso de indisponibilidade', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('<html><body>502 Bad Gateway</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    const onApiUnavailable = vi.fn()
    const unsubscribe = subscribeToApiUnavailable(onApiUnavailable)

    const error = await apiRequest('/statements', { op: 'statement.list' }).catch((e: unknown) => e)
    unsubscribe()

    expect(error).not.toBeInstanceOf(UnreadableResponseError)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(502)
    expect((error as ApiError).isServerError).toBe(true)
    expect((error as ApiError).message).toBe(
      'O sistema está com instabilidade. Tente de novo em alguns instantes.',
    )
    expect((error as ApiError).message).not.toContain('html')
    expect(onApiUnavailable).toHaveBeenCalledTimes(1)
  })

  it('corpo não-JSON numa resposta de SUCESSO continua UnreadableResponseError', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('<html><body>ok</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    const error = await apiRequest('/statements', {
      op: 'statement.list',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(UnreadableResponseError)
    expect((error as UnreadableResponseError).message).toBe(
      'Recebemos uma resposta inesperada do servidor. Tente de novo em instantes.',
    )
  })

  it('401 com corpo não-JSON ainda aciona o refresh de token', async () => {
    storage.tokens = { accessToken: 'a-vencido', refreshToken: 'r1' }
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response('<html><body>401 Unauthorized</body></html>', {
          status: 401,
          headers: { 'Content-Type': 'text/html' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { accessToken: 'access-2', refreshToken: 'refresh-2' }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { items: [] }))

    const result = await apiRequest('/statements', { op: 'statement.list' })

    expect(result).toEqual({ items: [] })
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3)
    expect(vi.mocked(fetch).mock.calls[1]?.[0]).toContain('/auth/refresh')
    storage.tokens = null
  })

  it('nunca deixa "A API respondeu com status N" chegar ao usuário', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(422, { message: 'Statement is OPEN; a nota fiscal is recorded while...' }),
    )

    const error = await apiRequest('/statements/1', {
      op: 'statement.transition',
      method: 'PATCH',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)

    expect((error as ApiError).message).toBe('Informe o motivo para concluir esta ação.')
    expect((error as ApiError).message).not.toContain('status')
    expect((error as ApiError).message).not.toContain('422')
    // O texto do backend continua acessível para diagnóstico.
    expect((error as ApiError).technicalMessage).toContain('Statement is OPEN')
  })

  it('a operação separa dois 409 que o status sozinho confunde', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(409, { message: 'not attachable' }))
      .mockResolvedValueOnce(
        jsonResponse(409, { code: 'STATEMENT_ILLEGAL_TRANSITION', message: 'illegal' }),
      )

    const attach = await apiRequest('/statements/1/attachment', {
      op: 'statement.attach',
      method: 'POST',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)
    const transition = await apiRequest('/statements/1', {
      op: 'statement.transition',
      method: 'PATCH',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)

    expect((attach as ApiError).message).toBe(
      'Este extrato não aceita mais anexos na situação atual.',
    )
    expect((transition as ApiError).message).toBe(
      'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
    )
  })

  it('código desconhecido cai na cadeia seguinte, sem vazar o código', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(403, { code: 'CODIGO_QUE_NAO_EXISTE_AINDA', message: 'nope' }),
    )

    const error = await apiRequest('/statements', {
      op: 'statement.list',
      skipHealthNotification: true,
    }).catch((e: unknown) => e)

    expect((error as ApiError).message).toBe(
      'Você não tem acesso aos extratos desse estabelecimento.',
    )
    expect((error as ApiError).message).not.toContain('CODIGO_QUE_NAO_EXISTE_AINDA')
  })
})

describe('apiRequest — ciclo de refresh no 401 (PP-45)', () => {
  const refreshCalls = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'))
  const authOf = (init: RequestInit | undefined) =>
    (init?.headers as Record<string, string> | undefined)?.Authorization

  let sessionExpired: ReturnType<typeof vi.fn<(event: Event) => void>>
  let sessionEnded: ReturnType<typeof vi.fn<(event: Event) => void>>
  let sessionRevoked: ReturnType<typeof vi.fn<(event: Event) => void>>

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    storage.tokens = { accessToken: 'a-vencido', refreshToken: 'r1' }
    sessionExpired = vi.fn<(event: Event) => void>()
    sessionEnded = vi.fn<(event: Event) => void>()
    sessionRevoked = vi.fn<(event: Event) => void>()
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, sessionExpired)
    window.addEventListener(AUTH_SESSION_ENDED_EVENT, sessionEnded)
    window.addEventListener(AUTH_SESSION_REVOKED_EVENT, sessionRevoked)
  })

  afterEach(() => {
    window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, sessionExpired)
    window.removeEventListener(AUTH_SESSION_ENDED_EVENT, sessionEnded)
    window.removeEventListener(AUTH_SESSION_REVOKED_EVENT, sessionRevoked)
    vi.unstubAllGlobals()
    vi.mocked(clearTokens).mockClear()
    storage.tokens = null
  })

  it('401 com o par trocado depois do envio: repete uma vez com o token vigente, sem refresh', async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (authOf(init) === 'Bearer a-vencido') {
        // Enquanto esta requisição voava, outro caminho gravou um par novo.
        storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
        return jsonResponse(401, { statusCode: 401, message: 'expired' })
      }
      return jsonResponse(200, { ok: true })
    })
    await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
    expect(refreshCalls()).toHaveLength(0)
    expect(vi.mocked(fetch).mock.calls).toHaveLength(2)
  })

  it('401 na repetição com um par mais novo já gravado: refaz UMA vez com ele', async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' })
      }
      if (authOf(init) === 'Bearer a-outro') return jsonResponse(200, { ok: true })
      if (authOf(init) === 'Bearer a-r') {
        storage.tokens = { accessToken: 'a-outro', refreshToken: 'r-outro' }
      }
      return jsonResponse(401, { statusCode: 401, message: 'expired' })
    })
    await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
    expect(storage.tokens).toEqual({ accessToken: 'a-outro', refreshToken: 'r-outro' })
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  it('401 na repetição com o par de OUTRA conta gravado: SessionGoneError, sem refazer com ele', async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' })
      }
      if (authOf(init) === 'Bearer a-r') {
        storage.tokens = { accessToken: 'outra:v', refreshToken: 'r-v' }
      }
      return jsonResponse(401, { statusCode: 401, message: 'expired' })
    })
    await expect(apiRequest('/vouchers')).rejects.toBeInstanceOf(SessionGoneError)
    expect(
      vi.mocked(fetch).mock.calls.filter(([, init]) => authOf(init) === 'Bearer outra:v'),
    ).toHaveLength(0)
  })

  it('no máximo duas repetições: o par mudando a cada 401 não vira laço', async () => {
    let n = 0
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' })
      }
      n += 1
      storage.tokens = { accessToken: `a-${n}`, refreshToken: `r-${n}` }
      return jsonResponse(401, { statusCode: 401, message: 'expired' })
    })
    await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })
    expect(n).toBe(3)
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  it('par pela metade no storage: sem token no envio, o 401 volta como veio, sem limpar', async () => {
    storage.tokens = null
    localStorage.setItem('pagana_access_token', 'só-o-access')
    vi.mocked(fetch).mockResolvedValue(jsonResponse(401, { code: 'ALGUM_CODIGO', message: 'x' }))
    await expect(apiRequest('/vouchers')).rejects.toMatchObject({
      status: 401,
      code: 'ALGUM_CODIGO',
    })
    expect(clearTokens).not.toHaveBeenCalled()
    expect(refreshCalls()).toHaveLength(0)
    localStorage.removeItem('pagana_access_token')
  })

  it.each([
    [400, false],
    [401, true],
    [403, true],
    [404, false],
    [408, false],
    [429, false],
    [503, false],
  ])('refresh que volta %s: encerra a sessão? %s', async (status, ends) => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      String(url).endsWith('/auth/refresh')
        ? jsonResponse(status, { statusCode: status, message: 'x' })
        : jsonResponse(401, { statusCode: 401, message: 'expired' }),
    )
    await expect(apiRequest('/vouchers', { skipHealthNotification: true })).rejects.toBeInstanceOf(
      ApiError,
    )
    expect(storage.tokens === null).toBe(ends)
    expect(sessionExpired).toHaveBeenCalledTimes(ends ? 1 : 0)
  })

  it('401 com `code` fora da lista de domínio (ex.: guard embrulhado num corpo com code) ainda renova o token', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(401, { code: 'UNAUTHORIZED', message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'a-novo', refreshToken: 'r2' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))

    await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
    expect(refreshCalls()).toHaveLength(1)
    expect(storage.tokens?.refreshToken).toBe('r2')
  })

  it('401 com `code` de domínio não dispara refresh: é erro da tela, não sessão vencida', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(401, { code: 'CURRENT_PASSWORD_INVALID', message: 'x' }),
    )

    await expect(
      apiRequest('/auth/change-password', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'CURRENT_PASSWORD_INVALID',
    })

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(refreshCalls()).toHaveLength(0)
    expect(clearTokens).not.toHaveBeenCalled()
    expect(sessionExpired).not.toHaveBeenCalled()
    expect(storage.tokens?.refreshToken).toBe('r1')
  })

  it('`skipRefresh`: o 401 de sessão volta como veio, sem refresh em cadeia nem limpar o par', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(401, { statusCode: 401, message: 'Invalid or expired token' }),
    )
    await expect(apiRequest('/auth/me', { skipRefresh: true })).rejects.toMatchObject({
      status: 401,
    })
    expect(refreshCalls()).toHaveLength(0)
    expect(storage.tokens).toEqual({ accessToken: 'a-vencido', refreshToken: 'r1' })
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  describe('`noRenew` (PP-24, decisão D: o poll do sino não renova a sessão)', () => {
    const expiredResponse = () => jsonResponse(401, { statusCode: 401, message: 'expired' })

    it('o par desta requisição, ainda guardado e vencido: o 401 volta como veio, sem refresh nem limpar', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      expect(refreshCalls()).toHaveLength(0)
      expect(storage.tokens).toEqual({ accessToken: 'a-vencido', refreshToken: 'r1' })
      expect(sessionExpired).not.toHaveBeenCalled()
      expect(sessionEnded).not.toHaveBeenCalled()
    })

    it('o par trocado por outro caminho durante o voo (mesma conta): refaz com o vigente, sem refresh', async () => {
      vi.mocked(fetch).mockImplementation(async (_url, init) => {
        if (authOf(init) === 'Bearer a-vencido') {
          storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
          return expiredResponse()
        }
        return jsonResponse(200, { ok: true })
      })
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({ ok: true })
      expect(refreshCalls()).toHaveLength(0)
      expect(authOf(vi.mocked(fetch).mock.calls[1][1])).toBe('Bearer a-novo')
    })

    it('par novo gravado com a MESMA generation (duas abas sem navigator.locks): refaz com ele', async () => {
      vi.mocked(fetch).mockImplementation(async (_url, init) => {
        if (authOf(init) === 'Bearer a-vencido') {
          localStorage.setItem('pagana_access_token', 'a-outra-aba')
          return expiredResponse()
        }
        return jsonResponse(200, { ok: true })
      })
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({ ok: true })
      expect(authOf(vi.mocked(fetch).mock.calls[1][1])).toBe('Bearer a-outra-aba')
    })

    it('o par trocado pelo de OUTRA conta: não refaz com ele', async () => {
      vi.mocked(fetch).mockImplementation(async (_url, init) => {
        if (authOf(init) === 'Bearer a-vencido') {
          storage.tokens = { accessToken: 'outra:b', refreshToken: 'rb' }
          return expiredResponse()
        }
        return jsonResponse(200, { ok: true })
      })
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toBeInstanceOf(
        SessionGoneError,
      )
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
      expect(refreshCalls()).toHaveLength(0)
    })

    it('o par vigente (de outro caminho) também toma 401: volta como veio, sem encerrar a sessão', async () => {
      vi.mocked(fetch).mockImplementation(async (_url, init) => {
        if (authOf(init) === 'Bearer a-vencido') {
          storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
        }
        return expiredResponse()
      })
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      expect(refreshCalls()).toHaveLength(0)
      expect(storage.tokens).toEqual({ accessToken: 'a-novo', refreshToken: 'r2' })
      expect(clearTokens).not.toHaveBeenCalled()
      expect(sessionExpired).not.toHaveBeenCalled()
    })

    it('com o par que tomou o 401 ainda guardado, a próxima `noRenew` não sai para a rede', async () => {
      vi.mocked(fetch).mockResolvedValue(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    })

    it('a pausa é só das `noRenew`: uma requisição comum com o mesmo par sai e renova', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      vi.mocked(fetch)
        .mockResolvedValueOnce(expiredResponse())
        .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'a2', refreshToken: 'r2' }))
        .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
      expect(refreshCalls()).toHaveLength(1)
    })

    it('qualquer gravação do par (a navegação renovou) libera a próxima `noRenew`', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      storage.tokens = { accessToken: 'a-renovado', refreshToken: 'r2' }
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({ ok: true })
      expect(authOf(vi.mocked(fetch).mock.calls[1][1])).toBe('Bearer a-renovado')
    })

    it('outro access token com a mesma `generation` (duas abas sem navigator.locks) também libera', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      localStorage.setItem('pagana_access_token', 'a-outra-aba')
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({ ok: true })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2)
    })

    it('`skipRefresh` junto com `noRenew`: o 401 volta como veio, sem refazer com o par novo', async () => {
      vi.mocked(fetch).mockImplementation(async () => {
        storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
        return expiredResponse()
      })
      await expect(
        apiRequest('/notifications', { noRenew: true, skipRefresh: true }),
      ).rejects.toMatchObject({ status: 401 })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    })

    it('uma resposta de sucesso com o par marcado (401 passageiro) acaba com a pausa', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      // A navegação, com o MESMO par, recebe 200: o servidor aceita o par.
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { unreadCount: 1 }))
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({
        unreadCount: 1,
      })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3)
    })

    it('um sucesso que saiu ANTES da marca (lento) não desfaz a pausa', async () => {
      let answerSlow!: (response: Response) => void
      vi.mocked(fetch)
        .mockImplementationOnce(() => new Promise<Response>((resolve) => (answerSlow = resolve)))
        .mockResolvedValueOnce(expiredResponse())
      const slow = apiRequest('/vouchers')
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      answerSlow(jsonResponse(200, { ok: true }))
      await expect(slow).resolves.toEqual({ ok: true })
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2)
    })

    it('um 401 lento, enviado ANTES de um sucesso mais novo, não pausa de novo', async () => {
      let answerSlow!: (response: Response) => void
      vi.mocked(fetch)
        .mockImplementationOnce(() => new Promise<Response>((resolve) => (answerSlow = resolve)))
        .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
        .mockResolvedValueOnce(jsonResponse(200, { unreadCount: 2 }))
      const slowPoll = apiRequest('/notifications', { noRenew: true })
      await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })
      answerSlow(expiredResponse())
      await expect(slowPoll).rejects.toMatchObject({ status: 401 })
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({
        unreadCount: 2,
      })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3)
    })

    it('um 404 com o par marcado (o servidor autenticou) também desfaz a pausa', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(404, { statusCode: 404, message: 'x' }))
      await expect(apiRequest('/vouchers/nao-existe')).rejects.toMatchObject({ status: 404 })
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { unreadCount: 0 }))
      await expect(apiRequest('/notifications', { noRenew: true })).resolves.toEqual({
        unreadCount: 0,
      })
    })

    it('o 401 local mantém o `code` do servidor', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonResponse(401, { statusCode: 401, message: 'expired', code: 'TOKEN_EXPIRED' }),
      )
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
        code: 'TOKEN_EXPIRED',
        serverMessage: 'expired',
      })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    })

    it('o 401 local do par recusado leva o `op` de quem pediu', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(
        apiRequest('/notifications', { noRenew: true, op: 'notification.list' }),
      ).rejects.toMatchObject({ status: 401 })
      await expect(
        apiRequest('/vouchers', { noRenew: true, op: 'voucher.list' }),
      ).rejects.toMatchObject({ status: 401, op: 'voucher.list' })
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    })

    it('sem par guardado, `noRenew` não sai para a rede', async () => {
      storage.tokens = null
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toBeInstanceOf(
        SessionGoneError,
      )
      expect(vi.mocked(fetch)).not.toHaveBeenCalled()
    })

    it('`skipAuth` ignora a pausa (não manda o par)', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(expiredResponse())
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      await expect(apiRequest('/public', { noRenew: true, skipAuth: true })).resolves.toEqual({
        ok: true,
      })
    })

    it('SESSION_REVOKED: encerra e anuncia como qualquer requisição (encerrar não é renovar)', async () => {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(401, { statusCode: 401, message: 'revoked', code: 'SESSION_REVOKED' }),
      )
      await expect(apiRequest('/notifications', { noRenew: true })).rejects.toMatchObject({
        status: 401,
      })
      expect(refreshCalls()).toHaveLength(0)
      expect(storage.tokens).toBeNull()
      expect(readEndReason()).toBe('session_revoked')
      expect(sessionRevoked).toHaveBeenCalledTimes(1)
    })
  })

  it('401 sem `code` (guard de JWT) renova e repete com o token novo', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        jsonResponse(401, { statusCode: 401, message: 'Invalid or expired token' }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'a2', refreshToken: 'r2' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))

    await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })

    expect(refreshCalls()).toHaveLength(1)
    expect(authOf(vi.mocked(fetch).mock.calls[2][1])).toBe('Bearer a2')
    expect(storage.tokens).toEqual({ accessToken: 'a2', refreshToken: 'r2' })
  })

  it('401 com `code` na repetição pós-refresh devolve o erro de domínio sem derrubar a sessão', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(401, { statusCode: 401, message: 'expired' }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'a2', refreshToken: 'r2' }))
      .mockResolvedValueOnce(jsonResponse(401, { code: 'CURRENT_PASSWORD_INVALID', message: 'x' }))

    await expect(
      apiRequest('/auth/change-password', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      code: 'CURRENT_PASSWORD_INVALID',
    })
    expect(sessionExpired).not.toHaveBeenCalled()
    expect(storage.tokens?.refreshToken).toBe('r2')
  })

  it('duas requisições simultâneas com token vencido fazem um único POST /auth/refresh', async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        return jsonResponse(200, { accessToken: 'a2', refreshToken: 'r2' })
      }
      return authOf(init) === 'Bearer a2'
        ? jsonResponse(200, { url: String(url) })
        : jsonResponse(401, { statusCode: 401, message: 'expired' })
    })

    const [first, second] = await Promise.all([apiRequest('/vouchers'), apiRequest('/users')])

    expect(first).toMatchObject({ url: expect.stringContaining('/vouchers') })
    expect(second).toMatchObject({ url: expect.stringContaining('/users') })
    expect(refreshCalls()).toHaveLength(1)
  })

  it.each([
    ['503', () => jsonResponse(503, { message: 'indisponível' })],
    ['erro de rede', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('refresh que falha por %s relança e MANTÉM a sessão', async (_label, refreshResponse) => {
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith('/auth/refresh')
        ? (refreshResponse() as Promise<Response>)
        : Promise.resolve(jsonResponse(401, { statusCode: 401, message: 'expired' })),
    )

    await expect(apiRequest('/vouchers', { skipHealthNotification: true })).rejects.toBeInstanceOf(
      ApiError,
    )

    expect(clearTokens).not.toHaveBeenCalled()
    expect(sessionExpired).not.toHaveBeenCalled()
    expect(storage.tokens).toEqual({ accessToken: 'a-vencido', refreshToken: 'r1' })
  })

  it('expireIfStillMine: um só fim de sessão — limpa com o motivo e devolve só se limpou, sem anunciar', async () => {
    const mine = readSession()
    await expect(expireIfStillMine(mine, { reason: 'password_changed' })).resolves.toBe(true)
    expect(storage.tokens).toBeNull()
    expect(readEndReason()).toBe('password_changed')

    storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
    // Par novo de outro escritor: não é apagado.
    await expect(expireIfStillMine(mine)).resolves.toBe(false)
    expect(storage.tokens).toEqual({ accessToken: 'a-novo', refreshToken: 'r2' })

    await expect(expireIfStillMine(readSession())).resolves.toBe(true)
    expect(readEndReason()).toBe('expired')
    // Anunciar fica com quem chama (o apiRequest, o provider).
    expect(sessionExpired).not.toHaveBeenCalled()
    expect(sessionEnded).not.toHaveBeenCalled()
  })

  it('PP-369: requisição com 401 SESSION_REVOKED (perfil editado) encerra a sessão sem refresh, com o aviso de sessão revogada', async () => {
    const revoked = {
      statusCode: 401,
      message: 'Token has been revoked',
      code: 'SESSION_REVOKED',
    }
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(jsonResponse(401, revoked)))

    await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })

    expect(refreshCalls()).toHaveLength(0)
    expect(storage.tokens).toBeNull()
    expect(readEndReason()).toBe('session_revoked')
    expect(sessionRevoked).toHaveBeenCalledTimes(1)
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  it('refresh recusado com `SESSION_REVOKED`: encerra com o aviso de sessão revogada, não "expirou"', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      Promise.resolve(
        String(url).endsWith('/auth/refresh')
          ? jsonResponse(401, {
              statusCode: 401,
              message: 'Token has been revoked',
              code: 'SESSION_REVOKED',
            })
          : jsonResponse(401, { statusCode: 401, message: 'expired' }),
      ),
    )

    await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })

    expect(storage.tokens).toBeNull()
    expect(readEndReason()).toBe('session_revoked')
    expect(sessionRevoked).toHaveBeenCalledTimes(1)
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  it('refresh recusado SEM `code`: continua encerrando como "expirou"', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      Promise.resolve(
        String(url).endsWith('/auth/refresh')
          ? jsonResponse(401, { statusCode: 401, message: 'Unauthorized' })
          : jsonResponse(401, { statusCode: 401, message: 'expired' }),
      ),
    )

    await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })

    expect(storage.tokens).toBeNull()
    expect(readEndReason()).toBe('expired')
    expect(sessionExpired).toHaveBeenCalledTimes(1)
    expect(sessionRevoked).not.toHaveBeenCalled()
  })

  describe('401 `SESSION_REVOKED` (PP-295)', () => {
    const revokedResponse = () =>
      jsonResponse(401, {
        statusCode: 401,
        message: 'Token has been revoked',
        code: 'SESSION_REVOKED',
      })

    it('401 SESSION_REVOKED: não chama /auth/refresh, limpa o par com session_revoked e anuncia o evento', async () => {
      vi.mocked(fetch).mockImplementation(async () => revokedResponse())

      await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })

      expect(refreshCalls()).toHaveLength(0)
      expect(storage.tokens).toBeNull()
      expect(readEndReason()).toBe('session_revoked')
      expect(sessionRevoked).toHaveBeenCalledTimes(1)
      expect(sessionExpired).not.toHaveBeenCalled()
    })

    it('401 sem code (token vencido comum): continua renovando uma vez e repete', async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(jsonResponse(401, { statusCode: 401, message: 'expired' }))
        .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'a2', refreshToken: 'r2' }))
        .mockResolvedValueOnce(jsonResponse(200, { ok: true }))

      await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })

      expect(refreshCalls()).toHaveLength(1)
      expect(sessionRevoked).not.toHaveBeenCalled()
      expect(storage.tokens).toEqual({ accessToken: 'a2', refreshToken: 'r2' })
    })

    it('três requisições simultâneas com SESSION_REVOKED: um só evento e nenhum refresh', async () => {
      vi.mocked(fetch).mockImplementation(async () => revokedResponse())
      const generationOf = () => Number(localStorage.getItem('pagana_auth_generation'))
      const before = generationOf()

      const results = await Promise.allSettled([
        apiRequest('/vouchers'),
        apiRequest('/users'),
        apiRequest('/benefits'),
      ])

      expect(results.every(({ status }) => status === 'rejected')).toBe(true)
      expect(refreshCalls()).toHaveLength(0)
      // Uma só limpeza: a `generation` sobe uma vez (a trava serializa as três).
      expect(generationOf()).toBe(before + 1)
      expect(storage.tokens).toBeNull()
      expect(readEndReason()).toBe('session_revoked')
      expect(sessionRevoked).toHaveBeenCalledTimes(1)
      expect(sessionExpired).not.toHaveBeenCalled()
      expect(sessionEnded).not.toHaveBeenCalled()
    })

    it('SESSION_REVOKED com o par trocado no meio (troca de senha): não apaga o par novo e refaz com ele', async () => {
      storage.tokens = { accessToken: 'a-velho', refreshToken: 'r-velho' }
      vi.mocked(fetch).mockImplementation(async (_url, init) => {
        if (authOf(init) === 'Bearer a-velho') {
          // A troca de senha desta aba gravou o par novo enquanto a requisição
          // voava; a resposta (do par velho, já revogado) chega depois.
          storage.tokens = { accessToken: 'a-novo', refreshToken: 'r-novo' }
          return revokedResponse()
        }
        return authOf(init) === 'Bearer a-novo'
          ? jsonResponse(200, { ok: true })
          : revokedResponse()
      })

      await expect(apiRequest('/vouchers')).resolves.toEqual({ ok: true })

      expect(refreshCalls()).toHaveLength(0)
      expect(storage.tokens).toEqual({ accessToken: 'a-novo', refreshToken: 'r-novo' })
      expect(clearTokens).not.toHaveBeenCalled()
      expect(sessionRevoked).not.toHaveBeenCalled()
    })
  })

  describe('par trocado enquanto o refresh estava em voo (troca voluntária de senha)', () => {
    // Segura a resposta do /auth/refresh até o teste trocar o par guardado.
    function holdRefresh(refreshResponse: () => Response) {
      let release!: () => void
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (String(url).endsWith('/auth/refresh')) {
          await released
          return refreshResponse()
        }
        return authOf(init) === 'Bearer a-novo'
          ? jsonResponse(200, { ok: true })
          : jsonResponse(401, { statusCode: 401, message: 'expired' })
      })
      return release
    }
    const waitForRefreshCall = () => vi.waitFor(() => expect(refreshCalls()).toHaveLength(1))

    it('refresh antigo recusado (401 revogado) não apaga o par novo e a requisição segue com ele', async () => {
      const release = holdRefresh(() =>
        jsonResponse(401, {
          statusCode: 401,
          message: 'Token has been revoked',
          code: 'SESSION_REVOKED',
        }),
      )
      const request = apiRequest('/vouchers')
      await waitForRefreshCall()
      storage.tokens = { accessToken: 'a-novo', refreshToken: 'r-novo' }
      release()

      await expect(request).resolves.toEqual({ ok: true })
      expect(storage.tokens).toEqual({ accessToken: 'a-novo', refreshToken: 'r-novo' })
      expect(clearTokens).not.toHaveBeenCalled()
      expect(sessionExpired).not.toHaveBeenCalled()
    })

    it('refresh antigo aceito não sobrescreve o par novo', async () => {
      const release = holdRefresh(() =>
        jsonResponse(200, { accessToken: 'a-velho', refreshToken: 'r-velho' }),
      )
      const request = apiRequest('/vouchers')
      await waitForRefreshCall()
      storage.tokens = { accessToken: 'a-novo', refreshToken: 'r-novo' }
      release()

      await expect(request).resolves.toEqual({ ok: true })
      expect(storage.tokens).toEqual({ accessToken: 'a-novo', refreshToken: 'r-novo' })
    })

    it('par limpo por RECUSA em outra aba durante o refresh: anuncia "expirou", não fim silencioso', async () => {
      const release = holdRefresh(() =>
        jsonResponse(200, { accessToken: 'a-velho', refreshToken: 'r-velho' }),
      )
      const request = apiRequest('/vouchers')
      await waitForRefreshCall()
      localStorage.setItem('pagana_auth_end_reason', 'expired')
      storage.tokens = null
      release()

      await expect(request).rejects.toBeInstanceOf(SessionGoneError)
      expect(sessionExpired).toHaveBeenCalledTimes(1)
      expect(sessionEnded).not.toHaveBeenCalled()
    })

    it('par limpo pela TROCA DE SENHA em outra aba durante o refresh: anuncia "a senha já foi alterada"', async () => {
      const passwordChanged = vi.fn()
      window.addEventListener(AUTH_SESSION_PASSWORD_CHANGED_EVENT, passwordChanged)
      try {
        const release = holdRefresh(() =>
          jsonResponse(200, { accessToken: 'a-velho', refreshToken: 'r-velho' }),
        )
        const request = apiRequest('/vouchers')
        await waitForRefreshCall()
        localStorage.setItem('pagana_auth_end_reason', 'password_changed')
        storage.tokens = null
        release()

        await expect(request).rejects.toBeInstanceOf(SessionGoneError)
        expect(passwordChanged).toHaveBeenCalledTimes(1)
        expect(sessionExpired).not.toHaveBeenCalled()
        expect(sessionEnded).not.toHaveBeenCalled()
      } finally {
        window.removeEventListener(AUTH_SESSION_PASSWORD_CHANGED_EVENT, passwordChanged)
      }
    })

    it('par apagado durante o refresh: a resposta não ressuscita a sessão e o fim é silencioso', async () => {
      const release = holdRefresh(() =>
        jsonResponse(200, { accessToken: 'a-velho', refreshToken: 'r-velho' }),
      )
      const request = apiRequest('/vouchers')
      await waitForRefreshCall()
      storage.tokens = null
      release()

      await expect(request).rejects.toBeInstanceOf(SessionGoneError)
      expect(storage.tokens).toBeNull()
      expect(sessionExpired).not.toHaveBeenCalled()
      expect(sessionEnded).toHaveBeenCalledTimes(1)
    })
  })

  it('nunca refaz com o par de OUTRA conta gravado depois do envio', async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (authOf(init) === 'Bearer a-vencido') {
        storage.tokens = { accessToken: 'outra:v', refreshToken: 'r-v' }
      }
      return jsonResponse(401, { statusCode: 401, message: 'expired' })
    })
    await expect(apiRequest('/vouchers')).rejects.toBeInstanceOf(SessionGoneError)
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1)
    expect(refreshCalls()).toHaveLength(0)
    expect(storage.tokens).toEqual({ accessToken: 'outra:v', refreshToken: 'r-v' })
  })

  it('outra aba renovou enquanto esta esperava a trava: usa o par atual, sem /auth/refresh', async () => {
    const sent = readSession()
    storage.tokens = { accessToken: 'a-da-outra-aba', refreshToken: 'r2' }
    await expect(refreshAccessToken(sent)).resolves.toBe('a-da-outra-aba')
    expect(refreshCalls()).toHaveLength(0)
  })

  it.each([
    ['par limpo depois do envio (logout)', true],
    ['storage já vazio ao tomar a trava', false],
  ])(
    'refresh `quiet` com o %s: SessionGoneError sem anunciar fim nem limpar — quem chamou decide (PP-203)',
    async (_label, snapshotBeforeClearing) => {
      const sent = snapshotBeforeClearing ? readSession() : ((storage.tokens = null), readSession())
      if (snapshotBeforeClearing) storage.tokens = null
      await expect(refreshAccessToken(sent, undefined, { quiet: true })).rejects.toBeInstanceOf(
        SessionGoneError,
      )
      expect(sessionEnded).not.toHaveBeenCalled()
      expect(sessionExpired).not.toHaveBeenCalled()
      expect(clearTokens).not.toHaveBeenCalled()
      expect(refreshCalls()).toHaveLength(0)
    },
  )

  it('controle: o mesmo par limpo depois do envio, sem `quiet`, anuncia o fim (logout)', async () => {
    const sent = readSession()
    storage.tokens = null
    await expect(refreshAccessToken(sent)).rejects.toBeInstanceOf(SessionGoneError)
    expect(sessionEnded).toHaveBeenCalledTimes(1)
  })

  it('refresh `quiet` com 200 ilegível: é fim, como sem `quiet` (o refresh token de uso único já foi gasto) — sai como recusa 401, sem limpar nem anunciar: quem chamou encerra', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { inesperado: true }))
    const sent = readSession()
    const error = await refreshAccessToken(sent, undefined, { quiet: true }).catch((e) => e)
    expect(isRefreshRefusal(error)).toBe(true)
    expect(error).toMatchObject({ status: 401 })
    expect(storage.tokens).toEqual({ accessToken: 'a-vencido', refreshToken: 'r1' })
    expect(sessionExpired).not.toHaveBeenCalled()
  })

  it('controle: o mesmo 200 ilegível sem `quiet` limpa o par e anuncia "expirou"', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { inesperado: true }))
    await expect(refreshAccessToken(readSession())).rejects.toMatchObject({ status: 401 })
    expect(storage.tokens).toBeNull()
    expect(sessionExpired).toHaveBeenCalledTimes(1)
  })

  it('par de dono ilegível: outro caminho renovou, mas o par novo não é entregue', async () => {
    storage.tokens = { accessToken: 'ilegivel', refreshToken: 'r1' }
    const sent = readSession()
    storage.tokens = { accessToken: 'a-novo', refreshToken: 'r2' }
    await expect(refreshAccessToken(sent)).rejects.toBeInstanceOf(SessionGoneError)
    expect(refreshCalls()).toHaveLength(0)
  })

  it('trava reentrante: quem já a segura roda inline (o refresh dentro da troca não espera por si)', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' }),
    )
    await expect(
      withAuthLock(async (lock) => refreshAccessToken(lock.session, lock)),
    ).resolves.toBe('a-r')
  })

  it('com Web Locks, o refresh roda sob a trava "pagana-auth-refresh" (entre abas)', async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run())
    vi.stubGlobal('navigator', { ...navigator, locks: { request } })
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' }),
    )
    await expect(refreshAccessToken()).resolves.toBe('a-r')
    expect(request).toHaveBeenCalledWith('pagana-auth-refresh', expect.any(Function))
  })

  describe('trava de credencial (troca de senha × refresh)', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void
      const promise = new Promise<T>((done) => {
        resolve = done
      })
      return { promise, resolve }
    }

    it('401 durante a troca: espera a troca e refaz com o par gravado, sem /auth/refresh', async () => {
      const change = deferred<void>()
      vi.mocked(fetch).mockImplementation(async (_url, init) =>
        authOf(init) === 'Bearer a-novo'
          ? jsonResponse(200, { ok: true })
          : jsonResponse(401, { statusCode: 401, message: 'expired' }),
      )
      const changing = withAuthLock(async () => {
        await change.promise
        storage.tokens = { accessToken: 'a-novo', refreshToken: 'r-novo' }
      })
      const request = apiRequest('/vouchers')
      await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls).toHaveLength(1))
      change.resolve()

      await expect(request).resolves.toEqual({ ok: true })
      await changing
      expect(refreshCalls()).toHaveLength(0)
      expect(sessionExpired).not.toHaveBeenCalled()
    })

    it('troca que falha sem gravar par: o refresh segue normalmente depois dela', async () => {
      const change = deferred<void>()
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (String(url).endsWith('/auth/refresh')) {
          return jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' })
        }
        return authOf(init) === 'Bearer a-r'
          ? jsonResponse(200, { ok: true })
          : jsonResponse(401, { statusCode: 401, message: 'expired' })
      })
      const changing = withAuthLock(async () => {
        await change.promise
        throw new Error('troca recusada')
      })
      const request = apiRequest('/vouchers')
      await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls).toHaveLength(1))
      expect(refreshCalls()).toHaveLength(0)
      change.resolve()

      await expect(changing).rejects.toThrow('troca recusada')
      await expect(request).resolves.toEqual({ ok: true })
      expect(refreshCalls()).toHaveLength(1)
    })

    it('a troca só começa depois do refresh em voo', async () => {
      const refresh = deferred<void>()
      const order: string[] = []
      vi.mocked(fetch).mockImplementation(async () => {
        await refresh.promise
        order.push('refresh respondeu')
        return jsonResponse(200, { accessToken: 'a-r', refreshToken: 'r-r' })
      })
      const refreshing = refreshAccessToken()
      const changing = withAuthLock(async () => {
        order.push('troca começou')
      })
      await Promise.resolve()
      expect(order).toEqual([])
      refresh.resolve()

      await Promise.all([refreshing, changing])
      expect(order).toEqual(['refresh respondeu', 'troca começou'])
    })

    it('troca que grava o par de OUTRA conta: a requisição não refaz com ele', async () => {
      const change = deferred<void>()
      vi.mocked(fetch).mockResolvedValue(jsonResponse(401, { statusCode: 401, message: 'x' }))
      const changing = withAuthLock(async () => {
        await change.promise
        storage.tokens = { accessToken: 'outra:v', refreshToken: 'r-v' }
      })
      const request = apiRequest('/vouchers')
      await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls).toHaveLength(1))
      change.resolve()

      await expect(request).rejects.toBeInstanceOf(SessionGoneError)
      await changing
      expect(vi.mocked(fetch).mock.calls).toHaveLength(1)
    })
  })

  it('401 com o storage vazio no envio: não tenta refresh, não limpa nem anuncia', async () => {
    storage.tokens = null
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(401, { statusCode: 401, message: 'Unauthorized' }),
    )

    await expect(apiRequest('/vouchers')).rejects.toMatchObject({ status: 401 })

    expect(refreshCalls()).toHaveLength(0)
    expect(sessionExpired).not.toHaveBeenCalled()
    expect(sessionEnded).not.toHaveBeenCalled()
  })
})

describe('downloadFile — teto de tempo', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/x')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /**
   * Uma resposta 200 cujo `blob()` devolve um `Blob` do jsdom — o mesmo
   * `Blob` global que `downloadFile` testa com `instanceof`.
   *
   * O corpo NÃO é um `Blob`: `Response` é o do Node (undici) e, no Node 22
   * (o do CI), construí-lo com o `Blob` do jsdom quebra em
   * `TypeError: object.stream is not a function` — o Blob do jsdom não tem
   * `.stream()`, que o undici chama ao embrulhar o corpo. No Node 24 passa, e
   * foi assim que o teste ficou verde na máquina de dev e vermelho no CI.
   */
  function fileResponse(): Response {
    const response = new Response('x', { status: 200 })
    vi.spyOn(response, 'blob').mockResolvedValue(new Blob(['x']))
    return response
  }

  /** Os `delay` com que `window.setTimeout` foi chamado durante o download. */
  async function timeoutsArmedBy(options?: { timeoutMs?: number }): Promise<unknown[]> {
    vi.mocked(fetch).mockResolvedValueOnce(fileResponse())
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout')
    await downloadFile('/vouchers/export?format=pdf', 'application/pdf', 'x.pdf', {
      skipHealthNotification: true,
      ...options,
    })
    return setTimeoutSpy.mock.calls.map(([, delay]) => delay)
  }

  it('o `Retry-After` do 429 chega à tela como segundos de espera (PP-325)', async () => {
    const response = new Response(
      JSON.stringify({ statusCode: 429, message: 'Rate limit exceeded.' }),
      { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '240' } },
    )
    vi.mocked(fetch).mockResolvedValueOnce(response)

    const error = await downloadFile('/vouchers/export?format=pdf', 'application/pdf', 'x.pdf', {
      op: 'voucher.export',
      skipHealthNotification: true,
    }).catch((err: unknown) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: 240 })
  })

  it('429 sem `Retry-After`: o tempo de espera fica ausente, nunca inventado', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(429, { statusCode: 429, message: 'Rate limit exceeded.' }),
    )

    const error = await downloadFile('/vouchers/export?format=pdf', 'application/pdf', 'x.pdf', {
      op: 'voucher.export',
      skipHealthNotification: true,
    }).catch((err: unknown) => err)

    expect(error).toMatchObject({ status: 429, retryAfterSeconds: undefined })
  })

  it('usa DOWNLOAD_TIMEOUT_MS, não os 15s das leituras JSON', async () => {
    // Um export do recorte inteiro (até ~20 mil linhas) leva mais que 15s para
    // ser gerado; abortar no cliente deixava o servidor trabalhando à toa.
    expect(await timeoutsArmedBy()).toContain(DOWNLOAD_TIMEOUT_MS)
  })

  it('respeita um timeoutMs explícito de quem chama', async () => {
    expect(await timeoutsArmedBy({ timeoutMs: 5_000 })).toContain(5_000)
  })
})
