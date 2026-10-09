import { describe, expect, it } from 'vitest'
import { normalizeError } from './normalizeError'
import { AppError } from './AppError'
import { httpError, networkError, timeoutError } from './factory'

describe('normalizeError — classificação por status', () => {
  it.each([
    [400, 'VALIDATION'],
    [401, 'AUTH'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [422, 'VALIDATION'],
    [429, 'RATE_LIMIT'],
    [500, 'SERVER'],
    [502, 'SERVER'],
    [503, 'SERVER'],
  ] as const)('status %i vira kind %s', (status, kind) => {
    const source = httpError('voucher.list', status, { technicalMessage: 'falha técnica' })
    const result = normalizeError(source)
    expect(result.kind).toBe(kind)
    expect(result.status).toBe(status)
  })

  it('timeout vira kind NETWORK', () => {
    const source = timeoutError('voucher.list', 15000)
    const result = normalizeError(source)
    expect(result.kind).toBe('NETWORK')
    expect(result.status).toBeUndefined()
  })

  it('erro de rede vira kind NETWORK', () => {
    const source = networkError('voucher.list', new TypeError('Network request failed'))
    const result = normalizeError(source)
    expect(result.kind).toBe('NETWORK')
  })
})

describe('normalizeError — passagem e desconhecido', () => {
  it('um AppError já normalizado é retornado sem reconstruir', () => {
    const original = new AppError({ kind: 'SERVER', message: 'já normalizado' })
    expect(normalizeError(original)).toBe(original)
  })

  it('erro totalmente desconhecido vira kind UNKNOWN com mensagem genérica', () => {
    const result = normalizeError(new Error('detalhe interno do stack trace'))
    expect(result.kind).toBe('UNKNOWN')
    expect(result.message).not.toContain('detalhe interno do stack trace')
    expect(result.details).toContain('detalhe interno do stack trace')
  })

  it('um valor lançado que nem é Error também vira AppError seguro', () => {
    const result = normalizeError('string qualquer lançada')
    expect(result.kind).toBe('UNKNOWN')
    expect(result.message).not.toBe('string qualquer lançada')
  })
})
