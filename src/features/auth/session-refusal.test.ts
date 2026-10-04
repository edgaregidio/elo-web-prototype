import { describe, expect, it } from 'vitest'
import { ApiError, isWriteOutcomeUnknown } from '../../lib/api/api-error'
import { SESSION_REFUSAL_MESSAGES, ownSessionEndReasonOf } from './session-refusal'

const refusal = (message: string) =>
  new ApiError({ message: 'x', status: 401, responseBody: { statusCode: 401, message } })

describe('ownSessionEndReasonOf — o motivo pelo corpo da recusa (PP-203)', () => {
  it('"Token is no longer valid" (conta desativada) → deactivated', () => {
    expect(ownSessionEndReasonOf(refusal(SESSION_REFUSAL_MESSAGES.inactive))).toBe('deactivated')
  })
  it('"Token has been revoked" → access_changed', () => {
    expect(ownSessionEndReasonOf(refusal(SESSION_REFUSAL_MESSAGES.revoked))).toBe('access_changed')
  })
  it('qualquer outro texto → access_changed', () => {
    expect(ownSessionEndReasonOf(refusal('Unauthorized'))).toBe('access_changed')
    expect(ownSessionEndReasonOf(new Error('x'))).toBe('access_changed')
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
