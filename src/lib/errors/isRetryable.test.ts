import { describe, expect, it } from 'vitest'
import { isRetryable } from './isRetryable'
import { normalizeError } from './normalizeError'
import { httpError, networkError, timeoutError, uploadError } from './factory'

describe('isRetryable — reproduz o comportamento anterior de shouldRetryRequest', () => {
  it('4xx nunca é retryable', () => {
    for (const status of [400, 401, 403, 404, 405, 409, 413, 422, 429]) {
      const error = normalizeError(httpError('voucher.list', status, { technicalMessage: 'x' }))
      expect(isRetryable(error)).toBe(false)
    }
  })

  it('5xx é retryable', () => {
    for (const status of [500, 502, 503, 504]) {
      const error = normalizeError(httpError('voucher.list', status, { technicalMessage: 'x' }))
      expect(isRetryable(error)).toBe(true)
    }
  })

  it('falha de rede e timeout são retryable', () => {
    expect(isRetryable(normalizeError(networkError('voucher.list', new TypeError('offline'))))).toBe(
      true,
    )
    expect(isRetryable(normalizeError(timeoutError('voucher.list', 15_000)))).toBe(true)
  })

  it('falha de upload com status 4xx não é retryable, sem status é (mesma regra dos demais)', () => {
    const withStatus = normalizeError(
      uploadError('upload.put', { technicalMessage: 'x', status: 403 }),
    )
    expect(isRetryable(withStatus)).toBe(false)

    const withoutStatus = normalizeError(uploadError('upload.put', { technicalMessage: 'x' }))
    expect(isRetryable(withoutStatus)).toBe(true)
  })

  it('exceção que nunca teve resposta HTTP é retryable, como antes', () => {
    expect(isRetryable(normalizeError(new TypeError('bug qualquer')))).toBe(true)
  })
})
