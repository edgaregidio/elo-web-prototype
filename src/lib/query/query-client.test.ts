import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError } from '../api/api-error'
import { httpError } from '../errors/factory'
import { webErrorPresenter } from '../errors/errorPresenter'
import { queryClient } from './query-client'

/**
 * `MutationCache.onError` default — a borda que mostra o toast quando a
 * mutation não escreveu o seu próprio `onError`.
 *
 * Antes da correção, este default não consultava `isReportedGlobally`: uma
 * mutation sem `onError` próprio que falhasse por rede, timeout ou 5xx já
 * tinha levantado o banner `SystemUnavailable` dentro de `api-client.ts`, e
 * este default ainda mostrava o toast em cima — a duplicação que o PR quer
 * evitar. Ver RC do PR #61.
 */
describe('query-client — default de erro do MutationCache', () => {
  function callOnError(error: unknown, meta?: { skipGlobalErrorToast?: boolean }) {
    const onError = queryClient.getMutationCache().config.onError
    // @ts-expect-error — só os campos que o default realmente lê.
    return onError?.(error, undefined, undefined, { meta })
  }

  it('cala o toast quando a mutation já marcou skipGlobalErrorToast', () => {
    const presentSpy = vi.spyOn(webErrorPresenter, 'present').mockImplementation(() => {})

    callOnError(new Error('qualquer coisa'), { skipGlobalErrorToast: true })

    expect(presentSpy).not.toHaveBeenCalled()
    presentSpy.mockRestore()
  })

  it('cala o toast quando o erro já foi reportado globalmente (rede/5xx), mesmo sem a flag', () => {
    const presentSpy = vi.spyOn(webErrorPresenter, 'present').mockImplementation(() => {})

    callOnError(networkFailure())
    callOnError(httpError('statement.list', 503, { technicalMessage: 'x' }))

    expect(presentSpy).not.toHaveBeenCalled()
    presentSpy.mockRestore()
  })

  it('mostra o toast quando não há flag e o erro não foi reportado globalmente', () => {
    const presentSpy = vi.spyOn(webErrorPresenter, 'present').mockImplementation(() => {})

    callOnError(httpError('statement.list', 404, { technicalMessage: 'x' }))

    expect(presentSpy).toHaveBeenCalledTimes(1)
    presentSpy.mockRestore()
  })
})

function networkFailure(): NetworkError {
  return new NetworkError({
    op: 'statement.list',
    technicalMessage: 'falha de rede',
    userMessage: 'Sem conexão com a internet. Verifique sua rede e tente de novo.',
  })
}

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
