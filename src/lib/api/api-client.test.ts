import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from './api-client'
import { ApiError } from './api-error'
import { resetServerClock, serverClockOffset } from './server-clock'

vi.mock('../../features/auth/storage/token-storage', () => ({
  getTokens: () => null,
  saveTokens: vi.fn(),
  clearTokens: vi.fn(),
  validateAuthTokens: () => false,
}))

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
})

describe('apiRequest — relógio do servidor', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    resetServerClock()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetServerClock()
  })

  const datedResponse = (status = 200) => {
    const serverDate = new Date(Date.now() + 3 * 3600_000)
    return new Response('{}', {
      status,
      headers: { 'content-type': 'application/json', date: serverDate.toUTCString() },
    })
  }

  it.each([
    ['POST', { method: 'POST' }],
    ['GET no-store', { cache: 'no-store' as const }],
  ])('registra a diferença de relógio pelo cabeçalho Date (%s)', async (_label, options) => {
    vi.mocked(fetch).mockResolvedValueOnce(datedResponse())
    await apiRequest('/qualquer', { skipHealthNotification: true, ...options })
    const offset = serverClockOffset()
    expect(offset).not.toBeNull()
    expect(Math.abs(offset! - 3 * 3600_000)).toBeLessThan(2_000)
  })

  it('GET que um cache HTTP poderia servir e resposta de erro não contam', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(datedResponse())
    await apiRequest('/qualquer', { skipHealthNotification: true })
    vi.mocked(fetch).mockResolvedValueOnce(datedResponse(500))
    await apiRequest('/qualquer', { method: 'POST', skipHealthNotification: true }).catch(
      () => undefined,
    )
    expect(serverClockOffset()).toBeNull()
  })

  it('sem cabeçalho Date, o relógio do servidor continua desconhecido', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, {}))
    await apiRequest('/qualquer', { method: 'POST', skipHealthNotification: true })
    expect(serverClockOffset()).toBeNull()
  })
})
