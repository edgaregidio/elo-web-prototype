import type { AppError } from '../../lib/errors'

/**
 * Política de falha da baixa (porte de `validationFailurePolicy.ts` do app,
 * sobre `AppError.kind`).
 */

/** Só o backend decide esse código; nenhum outro lugar compara a string crua. */
const IDEMPOTENCY_KEY_CONFLICT_CODE = 'IDEMPOTENCY_KEY_CONFLICT'

/** Falhas que valem tentar de novo sem o operador agir (o `UNKNOWN` é tratado do mesmo jeito otimista). */
const RETRYABLE_KINDS: ReadonlyArray<AppError['kind']> = ['NETWORK', 'SERVER', 'RATE_LIMIT', 'UNKNOWN']

/**
 * Falhas em que a escrita pode ter sido gravada sem o cliente receber a
 * confirmação. `RATE_LIMIT` fica de fora: um 429 prova que o pedido nem foi
 * processado.
 */
const UNCERTAIN_RECORDING_KINDS: ReadonlyArray<AppError['kind']> = ['NETWORK', 'SERVER', 'UNKNOWN']

/**
 * É o 409 de conflito da chave de idempotência? Ele condena a chave (repetir
 * com ela falharia igual) e prova que nada foi gravado com ela.
 */
export function isIdempotencyKeyConflict(error: AppError): boolean {
  return error.code === IDEMPOTENCY_KEY_CONFLICT_CODE
}

/** A falha pode ser tentada de novo sozinha? Só o 409 de idempotência é exceção entre as classificadas (a nova tentativa vai com chave nova). */
export function isRetryableValidationFailure(error: AppError): boolean {
  return RETRYABLE_KINDS.includes(error.kind) || isIdempotencyKeyConflict(error)
}

/**
 * A falha deixa a dúvida "a entrega pode ter sido registrada"? Não cobre o
 * 409 de idempotência, que prova o oposto e é tratado à parte.
 */
export function mayHaveBeenRecorded(error: AppError): boolean {
  return UNCERTAIN_RECORDING_KINDS.includes(error.kind)
}
