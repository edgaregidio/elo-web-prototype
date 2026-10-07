import { describe, expect, it } from 'vitest'
import {
  ApiError,
  UnreadableResponseError,
  isNoReliableAnswer,
  isWriteOutcomeUnknown,
} from '../../lib/api/api-error'
import {
  SESSION_REFUSAL_MESSAGES,
  isSessionRefusalProof,
  ownWriteEndReason,
} from './session-refusal'

const refusal = (message: string, status = 401) =>
  new ApiError({ message: 'x', status, responseBody: { statusCode: status, message } })

describe('isSessionRefusalProof — só os 401 de `refuseSession`', () => {
  it.each([
    ['revoked', refusal(SESSION_REFUSAL_MESSAGES.revoked), true],
    ['no longer valid', refusal(SESSION_REFUSAL_MESSAGES.noLongerValid), true],
    ['jwt expired', refusal('jwt expired'), false],
    ['corpo sem texto', new ApiError({ message: 'x', status: 401 }), false],
    ['403 com o texto', refusal(SESSION_REFUSAL_MESSAGES.revoked, 403), false],
    ['não-ApiError', new Error(SESSION_REFUSAL_MESSAGES.revoked), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isSessionRefusalProof(error)).toBe(expected)
  })
})

describe('ownWriteEndReason — o rótulo vem da escrita, não do texto (PP-203)', () => {
  const revoked = refusal(SESSION_REFUSAL_MESSAGES.revoked)
  const noLongerValid = refusal(SESSION_REFUSAL_MESSAGES.noLongerValid)

  it.each([
    [revoked, { deactivates: true, outcomeLost: false }, 'deactivated'],
    [noLongerValid, { deactivates: false, outcomeLost: false }, 'access_changed'],
    [revoked, { deactivates: false, outcomeLost: false }, 'access_changed'],
    [revoked, { deactivates: false, outcomeLost: true }, 'access_may_have_changed'],
    [noLongerValid, { deactivates: true, outcomeLost: true }, 'deactivated'],
    // Resposta perdida e "revoked": a conta continua ativa — cauteloso.
    [revoked, { deactivates: true, outcomeLost: true }, 'access_may_have_changed'],
    [noLongerValid, { deactivates: false, outcomeLost: true }, 'access_may_have_changed'],
    [refusal('jwt expired'), { deactivates: true, outcomeLost: false }, 'expired'],
    [
      refusal(SESSION_REFUSAL_MESSAGES.revoked, 403),
      { deactivates: false, outcomeLost: true },
      'expired',
    ],
  ] as const)('%#: → %s', (error, context, expected) => {
    expect(ownWriteEndReason(error, context)).toBe(expected)
  })
})

describe('isNoReliableAnswer — o que conta como resposta perdida', () => {
  it.each([
    ['rede/timeout', new ApiError({ message: 'x' }), true],
    ['5xx', new ApiError({ message: 'x', status: 503 }), true],
    // Um erro que não é resposta HTTP é bug, não resultado desconhecido.
    ['não-HTTP', new TypeError('x'), false],
    ['4xx', new ApiError({ message: 'x', status: 400 }), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isNoReliableAnswer(error)).toBe(expected)
  })
})

describe('isWriteOutcomeUnknown — a escrita pode ter valido?', () => {
  it.each([
    ['rede/timeout', new ApiError({ message: 'x' }), true],
    ['5xx', new ApiError({ message: 'x', status: 503 }), true],
    // 2xx com corpo ilegível (proxy trocou o corpo): o servidor disse sucesso.
    ['2xx ilegível', new UnreadableResponseError({ message: 'x', status: 200 }), true],
    ['4xx', new ApiError({ message: 'x', status: 400 }), false],
    ['não-HTTP', new TypeError('x'), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isWriteOutcomeUnknown(error)).toBe(expected)
  })
})
