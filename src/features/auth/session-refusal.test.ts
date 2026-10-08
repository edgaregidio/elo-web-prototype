import { describe, expect, it } from 'vitest'
import {
  ApiError,
  UnreadableResponseError,
  isNoReliableAnswer,
  isWriteOutcomeUnknown,
} from '../../lib/api/api-error'
import { SESSION_REFUSAL_CODES, isSessionRefusalProof, ownWriteEndReason } from './session-refusal'

const REVOKED_TEXT = 'Token has been revoked'
const INACTIVE_TEXT = 'Token is no longer valid'

const refusal = (message: string, code?: string, status = 401) =>
  new ApiError({
    message: 'x',
    status,
    responseBody: { statusCode: status, message, ...(code && { code }) },
  })

describe('isSessionRefusalProof — só os 401 de `refuseSession`, pelo `code`', () => {
  it.each([
    ['SESSION_REVOKED', refusal(REVOKED_TEXT, SESSION_REFUSAL_CODES.revoked), true],
    ['SESSION_INACTIVE', refusal(INACTIVE_TEXT, SESSION_REFUSAL_CODES.inactive), true],
    // O `code` decide, não o texto: outra redação continua sendo prova...
    ['code com outro texto', refusal('Sessão revogada', SESSION_REFUSAL_CODES.revoked), true],
    // ...e o texto em inglês sem `code` (API sem a #371) não é.
    ['texto de revoked sem code', refusal(REVOKED_TEXT), false],
    ['texto de inactive sem code', refusal(INACTIVE_TEXT), false],
    ['jwt expired', refusal('jwt expired'), false],
    ['outro code', refusal(REVOKED_TEXT, 'CURRENT_PASSWORD_INVALID'), false],
    ['corpo sem texto', new ApiError({ message: 'x', status: 401 }), false],
    ['403 com o code', refusal(REVOKED_TEXT, SESSION_REFUSAL_CODES.revoked, 403), false],
    ['não-ApiError', new Error(REVOKED_TEXT), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isSessionRefusalProof(error)).toBe(expected)
  })
})

describe('ownWriteEndReason — o rótulo vem da escrita, não do texto (PP-203)', () => {
  const revoked = refusal(REVOKED_TEXT, SESSION_REFUSAL_CODES.revoked)
  const noLongerValid = refusal(INACTIVE_TEXT, SESSION_REFUSAL_CODES.inactive)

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
    [refusal(REVOKED_TEXT), { deactivates: false, outcomeLost: false }, 'expired'],
    [
      refusal(REVOKED_TEXT, SESSION_REFUSAL_CODES.revoked, 403),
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
