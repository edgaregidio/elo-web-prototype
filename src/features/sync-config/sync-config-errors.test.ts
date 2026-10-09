import { describe, expect, it } from 'vitest'
import { SessionGoneError } from '../../lib/api/api-client'
import {
  ApiError,
  NetworkError,
  TimeoutError,
  UnreadableResponseError,
} from '../../lib/api/api-error'
import { normalizeError } from '../../lib/errors/normalizeError'
import { isRetryable } from '../../lib/errors/isRetryable'
import { isUncertainWriteError, UnexpectedSyncConfigResponseError } from './sync-config-errors'

describe('isUncertainWriteError', () => {
  it('sem resposta confiável (rede, timeout, 5xx): a escrita pode ter sido aplicada', () => {
    expect(isUncertainWriteError(new NetworkError({ message: 'offline' }))).toBe(true)
    expect(isUncertainWriteError(new TimeoutError({ message: 'timeout' }))).toBe(true)
    expect(isUncertainWriteError(new ApiError({ message: '503', status: 503 }))).toBe(true)
  })

  it('2xx ilegível (inclusive fora do formato desta tela): a escrita chegou', () => {
    expect(
      isUncertainWriteError(new UnreadableResponseError({ status: 202, message: 'html' })),
    ).toBe(true)
    expect(isUncertainWriteError(new UnexpectedSyncConfigResponseError('push ausente'))).toBe(true)
  })

  it('recusa 4xx e sessão encerrada: nada foi aplicado', () => {
    expect(isUncertainWriteError(new ApiError({ message: '409', status: 409 }))).toBe(false)
    expect(isUncertainWriteError(new ApiError({ message: '422', status: 422 }))).toBe(false)
    expect(isUncertainWriteError(new SessionGoneError())).toBe(false)
  })

  it('exceção desconhecida: na dúvida, incerta', () => {
    expect(isUncertainWriteError(new TypeError('x is undefined'))).toBe(true)
  })
})

describe('UnexpectedSyncConfigResponseError', () => {
  it('é uma resposta ilegível que não se repete (formato não melhora tentando de novo)', () => {
    const err = new UnexpectedSyncConfigResponseError('draft sem dimensões')
    expect(err).toBeInstanceOf(UnreadableResponseError)
    expect(err.technicalMessage).toMatch(/draft sem dimensões/)
    // O texto técnico não vai para a tela.
    expect(err.message).not.toMatch(/draft/)
    expect(isRetryable(normalizeError(err))).toBe(false)
  })
})
