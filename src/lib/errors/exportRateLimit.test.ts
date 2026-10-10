import { describe, expect, it } from 'vitest'
import { ApiError, parseRetryAfter } from '../api/api-error'
import { EXPORT_RATE_LIMITED, describeExportRateLimit, formatWait } from './exportRateLimit'
import { httpError } from './factory'

describe('parseRetryAfter', () => {
  it('lê os segundos inteiros que a API escreve', () => {
    expect(parseRetryAfter('240')).toBe(240)
    expect(parseRetryAfter(' 7 ')).toBe(7)
  })

  it('ausente, vazio, zero ou fora da forma em segundos: não sabe quanto esperar', () => {
    expect(parseRetryAfter(null)).toBeUndefined()
    expect(parseRetryAfter('')).toBeUndefined()
    expect(parseRetryAfter('0')).toBeUndefined()
    expect(parseRetryAfter('-5')).toBeUndefined()
    expect(parseRetryAfter('1.5')).toBeUndefined()
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeUndefined()
  })
})

describe('formatWait', () => {
  it('segundos abaixo de um minuto, no singular e no plural', () => {
    expect(formatWait(1)).toBe('1 segundo')
    expect(formatWait(45)).toBe('45 segundos')
  })

  it('minutos arredondados para cima — nunca manda voltar cedo', () => {
    expect(formatWait(60)).toBe('1 minuto')
    expect(formatWait(61)).toBe('2 minutos')
    expect(formatWait(241)).toBe('5 minutos')
  })
})

describe('describeExportRateLimit', () => {
  it('informa o tempo de espera devolvido pela API', () => {
    const err = httpError('voucher.export', 429, {
      technicalMessage: 'Rate limit exceeded.',
      retryAfterSeconds: 180,
    })
    expect(describeExportRateLimit(err)).toBe(
      'Muitos downloads em sequência. Aguarde 3 minutos e tente de novo.',
    )
  })

  it('sem o cabeçalho, ainda avisa que é preciso esperar — sem inventar um tempo', () => {
    const err = httpError('account.export', 429, { technicalMessage: 'Rate limit exceeded.' })
    expect(describeExportRateLimit(err)).toBe(EXPORT_RATE_LIMITED)
    expect(describeExportRateLimit(new Error('boom'))).toBe(EXPORT_RATE_LIMITED)
  })

  it('o dicionário já resolve o 429 das duas exportações, e nunca com o texto técnico', () => {
    for (const op of ['voucher.export', 'account.export'] as const) {
      const err: ApiError = httpError(op, 429, { technicalMessage: 'Rate limit exceeded.' })
      expect(err.message).toBe(EXPORT_RATE_LIMITED)
      expect(err.message).not.toContain('Rate limit')
    }
  })
})
