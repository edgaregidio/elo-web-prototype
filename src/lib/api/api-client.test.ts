import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from './api-client'
import { ApiError, NetworkError, UnreadableResponseError } from './api-error'

vi.mock('../../../config/env', () => ({
  env: { apiUrl: 'http://api.test', apiTimeoutMs: 15000 },
}))

vi.mock('../../features/auth/storage/token-storage', () => ({
  getTokens: () => ({ accessToken: 'access-1', refreshToken: 'refresh-1' }),
  saveTokens: vi.fn(),
  clearTokens: vi.fn(),
  validateAuthTokens: () => true,
}))

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('api-client — código de erro do backend', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn()
  })

  /**
   * Este teste existe por causa de dois branches mortos.
   *
   * `Beneficiaries.tsx:165` e `Vouchers.tsx:214` ramificam em
   * `err.code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND'`, mas `api-client.ts` nunca
   * passava `code` ao construtor do `ApiError` — então a condição nunca era
   * verdadeira e o operador via "A API respondeu com status 422" no lugar da
   * mensagem que alguém escreveu para ele.
   *
   * Rodado contra o código anterior à correção, este teste FALHA — é o que
   * prova que o branch estava morto, e não apenas raro.
   */
  it('popula ApiError.code a partir do corpo da resposta', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse(422, {
        code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
        message: 'Benefit is not eligible for beneficiary kind COMPANY',
      }),
    )

    const error = await apiRequest('/vouchers', { op: 'voucher.issue', method: 'POST' }).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(422)
    expect((error as ApiError).code).toBe('BENEFIT_NOT_ELIGIBLE_FOR_KIND')
  })

  it('deixa code indefinido quando o corpo não traz um', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse(404, { statusCode: 404, message: 'Voucher not found', error: 'Not Found' }),
    )

    const error = await apiRequest('/vouchers/x', { op: 'voucher.get' }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBeUndefined()
  })
})

describe('api-client — normalização de falhas sem resposta HTTP', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn()
  })

  it('converte rejeição do fetch em NetworkError com mensagem PT-BR', async () => {
    vi.mocked(globalThis.fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    const error = await apiRequest('/statements', { op: 'statement.list' }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(NetworkError)
    expect((error as NetworkError).message).toBe(
      'Sem conexão com a internet. Verifique sua rede e tente de novo.',
    )
    expect((error as NetworkError).technicalMessage).toContain('Failed to fetch')
  })

  it('converte corpo HTML de gateway em UnreadableResponseError', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response('<html><body>502 Bad Gateway</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    const error = await apiRequest('/statements', { op: 'statement.list' }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(UnreadableResponseError)
    expect((error as UnreadableResponseError).message).toBe(
      'Recebemos uma resposta inesperada do servidor. Tente de novo em instantes.',
    )
    expect((error as UnreadableResponseError).message).not.toContain('html')
  })

  it('nunca deixa "A API respondeu com status N" chegar ao usuário', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse(422, { message: 'Statement is OPEN; a nota fiscal is recorded while...' }),
    )

    const error = await apiRequest('/statements/1', {
      op: 'statement.transition',
      method: 'PATCH',
    }).catch((e: unknown) => e)

    expect((error as ApiError).message).toBe('Informe o motivo para concluir esta ação.')
    expect((error as ApiError).message).not.toContain('status')
    expect((error as ApiError).message).not.toContain('422')
    // O texto do backend continua acessível para diagnóstico.
    expect((error as ApiError).technicalMessage).toContain('Statement is OPEN')
  })

  it('a operação separa dois 409 que o status sozinho confunde', async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse(409, { message: 'not attachable' }))
      .mockResolvedValueOnce(
        jsonResponse(409, { code: 'STATEMENT_ILLEGAL_TRANSITION', message: 'illegal' }),
      )

    const attach = await apiRequest('/statements/1/attachment', {
      op: 'statement.attach',
      method: 'POST',
    }).catch((e: unknown) => e)
    const transition = await apiRequest('/statements/1', {
      op: 'statement.transition',
      method: 'PATCH',
    }).catch((e: unknown) => e)

    expect((attach as ApiError).message).toBe(
      'Este extrato não aceita mais anexos na situação atual.',
    )
    expect((transition as ApiError).message).toBe(
      'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
    )
  })

  it('código desconhecido cai na cadeia seguinte, sem vazar o código', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse(403, { code: 'CODIGO_QUE_NAO_EXISTE_AINDA', message: 'nope' }),
    )

    const error = await apiRequest('/statements', { op: 'statement.list' }).catch((e: unknown) => e)

    expect((error as ApiError).message).toBe(
      'Você não tem acesso aos extratos desse estabelecimento.',
    )
    expect((error as ApiError).message).not.toContain('CODIGO_QUE_NAO_EXISTE_AINDA')
  })
})
