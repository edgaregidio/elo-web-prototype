import { describe, expect, it } from 'vitest'
import { ApiError } from './api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from './describe-api-error'

const fallback = 'Não foi possível concluir.'

describe('describeApiError', () => {
  it('prefere a tradução pelo `code` quando existe', () => {
    const err = new ApiError({ message: 'x', status: 422, code: 'BENEFIT_NOT_PRICED' })

    expect(
      describeApiError(err, {
        byCode: { BENEFIT_NOT_PRICED: 'Sem valor.' },
        byStatus: { 422: 'Qualquer 422.' },
        fallback,
      }),
    ).toBe('Sem valor.')
  })

  it('cai na tradução por status quando o `code` não está no mapa', () => {
    const err = new ApiError({ message: 'x', status: 409, code: 'DESCONHECIDO' })

    expect(describeApiError(err, { byStatus: { 409: 'Conflito.' }, fallback })).toBe('Conflito.')
  })

  it('cai no fallback para um ApiError sem código nem status mapeado', () => {
    const err = new ApiError({ message: 'x', status: 500 })

    expect(describeApiError(err, { byCode: { A: 'a' }, byStatus: { 409: 'c' }, fallback })).toBe(
      fallback,
    )
  })

  it('cai no fallback para um erro que não é ApiError', () => {
    expect(describeApiError(new Error('boom'), { fallback })).toBe(fallback)
    expect(describeApiError(undefined, { fallback })).toBe(fallback)
  })

  it('explica um erro de rede sem misturar com o fallback da operação', () => {
    const err = new ApiError({ message: 'Failed to fetch' })

    expect(describeApiError(err, { fallback })).toBe(COMMON_API_ERROR_MESSAGES.NETWORK)
  })

  it('traduz os códigos comuns a todos os formulários quando o chamador os inclui', () => {
    const err = new ApiError({ message: 'x', status: 409, code: 'TSE_OWNED_RESOURCE_READ_ONLY' })

    expect(describeApiError(err, { byCode: COMMON_API_ERROR_MESSAGES, fallback })).toBe(
      COMMON_API_ERROR_MESSAGES.TSE_OWNED_RESOURCE_READ_ONLY,
    )
  })
})
