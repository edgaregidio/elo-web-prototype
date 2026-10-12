import { describe, expect, it } from 'vitest'
import type { ApiError } from '../../lib/api/api-error'
import { normalizeError } from '../../lib/errors'
import { httpError, networkError } from '../../lib/errors/factory'
import type { ApiOperation } from '../../lib/errors/operations'

/**
 * PP-344 — as mensagens do reenvio do TSE saem da camada 2
 * (`operationMessages.ts`, par operação × status) pelo caminho sancionado,
 * `normalizeError(err).message`. Os códigos `TSE_REPLAY_*` são desta tela só e
 * NÃO entram em `sharedMessages.ts` (compartilhado com o App): cada um tem um
 * status próprio por operação, então o par já os separa.
 */
/** O erro como `api-client.ts` o constrói (mesma fábrica). */
function apiError(op: ApiOperation, status: number, code?: string): ApiError {
  const responseBody = {
    ...(code ? { code } : {}),
    message: 'gav-tse respondeu 500: stack trace interno, X-Admin-Token',
  }
  return httpError(op, status, {
    technicalMessage: responseBody.message,
    code,
    responseBody,
  })
}

const TECHNICAL = /status \d{3}|gav-tse respondeu|stack|X-Admin-Token|TSE_REPLAY_/

describe('mensagens do reenvio do TSE (PP-344)', () => {
  it.each([
    ['syncOps.replay', 400, undefined, /Revise o recurso, as chaves e o motivo/],
    ['syncOps.replay', 403, 'SUPERADMIN_REQUIRED', /superadmin Pagana/],
    ['syncOps.replay', 403, undefined, /superadmin Pagana/],
    ['syncOps.replay', 502, 'TSE_REPLAY_REJECTED', /recusou o reenvio\. Nada foi reenviado/],
    ['syncOps.replay', 503, 'TSE_REPLAY_UNAVAILABLE', /indisponível agora\. Nada foi reenviado/],
    ['syncOps.replay', 504, 'TSE_REPLAY_UNCONFIRMED', /pode ter sido aceito.*Não repita/],
    ['syncOps.replayJob', 404, 'TSE_REPLAY_JOB_NOT_FOUND', /100 mais recentes/],
    ['syncOps.replayJob', 503, 'TSE_REPLAY_UNAVAILABLE', /o reenvio continua/],
    ['syncOps.replayJob', 502, 'TSE_REPLAY_REJECTED', /recusou a consulta/],
    ['syncOps.replayContext', 403, undefined, /superadmin Pagana/],
  ] as const)('%s %d %s', (op, status, code, expected) => {
    const message = normalizeError(apiError(op, status, code)).message
    expect(message).toMatch(expected)
    expect(message).not.toMatch(TECHNICAL)
  })

  it('erro de rede no POST não diz que nada foi reenviado com certeza falsa', () => {
    const message = normalizeError(
      networkError('syncOps.replay', new TypeError('Failed to fetch')),
    ).message
    expect(message).not.toMatch(TECHNICAL)
    expect(message.length).toBeGreaterThan(0)
  })
})
