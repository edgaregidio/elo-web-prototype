import { describe, expect, it } from 'vitest'
import { AppError, type AppErrorKind } from '../../lib/errors'
import {
  isIdempotencyKeyConflict,
  isRetryableValidationFailure,
  mayHaveBeenRecorded,
} from './validation-failure-policy'

const err = (kind: AppErrorKind, code?: string) => new AppError({ kind, message: 'm', code })

describe('validation-failure-policy', () => {
  it.each(['NETWORK', 'SERVER', 'UNKNOWN'] as const)('%s deixa a dúvida de ter sido registrada', (k) => {
    expect(mayHaveBeenRecorded(err(k))).toBe(true)
  })
  it.each(['RATE_LIMIT', 'VALIDATION', 'FORBIDDEN', 'AUTH', 'NOT_FOUND', 'CONFLICT'] as const)(
    '%s prova que nada foi gravado',
    (k) => expect(mayHaveBeenRecorded(err(k))).toBe(false),
  )
  it('o 409 de idempotência é reconhecido pelo código, não pelo kind', () => {
    expect(isIdempotencyKeyConflict(err('CONFLICT', 'IDEMPOTENCY_KEY_CONFLICT'))).toBe(true)
    expect(isIdempotencyKeyConflict(err('CONFLICT'))).toBe(false)
    expect(mayHaveBeenRecorded(err('CONFLICT', 'IDEMPOTENCY_KEY_CONFLICT'))).toBe(false)
  })
  it('retentativa: transitórias e o 409 de idempotência; classificadas não', () => {
    for (const k of ['NETWORK', 'SERVER', 'RATE_LIMIT', 'UNKNOWN'] as const) {
      expect(isRetryableValidationFailure(err(k))).toBe(true)
    }
    expect(isRetryableValidationFailure(err('CONFLICT', 'IDEMPOTENCY_KEY_CONFLICT'))).toBe(true)
    expect(isRetryableValidationFailure(err('FORBIDDEN'))).toBe(false)
    expect(isRetryableValidationFailure(err('CONFLICT'))).toBe(false)
  })
})
