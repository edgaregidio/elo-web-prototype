import { describe, expect, it } from 'vitest'
import { ApiError, isWriteOutcomeUnknown } from '../../lib/api/api-error'
import { SESSION_REFUSAL_MESSAGES, sessionEndReasonOf } from './session-refusal'

const refusal = (message: string) =>
  new ApiError({ message: 'x', status: 401, responseBody: { statusCode: 401, message } })

describe('sessionEndReasonOf — o motivo pelo corpo da recusa (PP-203)', () => {
  it('401 "Token is no longer valid" (conta desativada) → deactivated', () => {
    expect(sessionEndReasonOf(refusal(SESSION_REFUSAL_MESSAGES.inactive))).toBe('deactivated')
  })
  it('401 "Token has been revoked" → access_changed', () => {
    expect(sessionEndReasonOf(refusal(SESSION_REFUSAL_MESSAGES.revoked))).toBe('access_changed')
  })
  it.each([
    ['refresh token vencido', refusal('jwt expired')],
    ['assinatura inválida', refusal('invalid signature')],
    ['corpo sem texto', new ApiError({ message: 'x', status: 401 })],
    [
      '403 com o texto de revogação',
      new ApiError({
        message: 'x',
        status: 403,
        responseBody: { message: SESSION_REFUSAL_MESSAGES.revoked },
      }),
    ],
    ['não-ApiError', new Error('x')],
  ])('%s → expired', (_label, error) => {
    expect(sessionEndReasonOf(error)).toBe('expired')
  })
})

describe('isWriteOutcomeUnknown', () => {
  it.each([
    ['rede/timeout', new ApiError({ message: 'x' }), true],
    ['5xx', new ApiError({ message: 'x', status: 503 }), true],
    ['não-HTTP', new TypeError('x'), true],
    ['4xx', new ApiError({ message: 'x', status: 400 }), false],
    ['401', new ApiError({ message: 'x', status: 401 }), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isWriteOutcomeUnknown(error)).toBe(expected)
  })
})
