import { describe, expect, it } from 'vitest'
import { queryClient } from './query-client'
import { ApiError } from '../api/api-error'

const retry = queryClient.getDefaultOptions().queries?.retry as (
  failureCount: number,
  error: unknown,
) => boolean

describe('política de novas tentativas', () => {
  it('não repete erro que se declara não-repetível', () => {
    const notRetryable = Object.assign(new Error('formato desconhecido'), { retryable: false })
    expect(retry(0, notRetryable)).toBe(false)
  })

  it('segue repetindo erro de servidor e erro sem marca, e nunca 4xx', () => {
    expect(retry(0, new ApiError({ message: '503', status: 503 }))).toBe(true)
    expect(retry(0, new Error('rede'))).toBe(true)
    expect(retry(0, new ApiError({ message: '404', status: 404 }))).toBe(false)
  })
})
