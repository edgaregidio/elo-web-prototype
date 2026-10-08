import { SessionGoneError } from '../../lib/api/api-client'
import { ApiError } from '../../lib/api/api-error'
import { normalizeError } from '../../lib/errors'
import { OPERATION_MESSAGES } from '../../lib/errors/operationMessages'

/**
 * As recusas do POST que o servidor CODIFICOU como "certamente não aceito".
 * Um 5xx sem um destes códigos (página de proxy, voucher-api caído no meio)
 * não prova nada sobre o gav-tse.
 */
const CERTAIN_REFUSAL_CODES = new Set(['TSE_REPLAY_REJECTED', 'TSE_REPLAY_UNAVAILABLE'])

/** A frase do 504 `TSE_REPLAY_UNCONFIRMED` — "pode ter sido aceito, não repita". */
export const UNCONFIRMED_REPLAY_MESSAGE: string = OPERATION_MESSAGES['syncOps.replay'][504]

/**
 * O POST de reenvio falhou SEM uma recusa segura: o gav-tse pode ter aceito e
 * o job pode estar rodando. Repetir abriria um segundo job, irreversível.
 *
 * - 504 `TSE_REPLAY_UNCONFIRMED` (o servidor não soube);
 * - timeout ou falha de rede do navegador (o pedido pode ter saído);
 * - 2xx ilegível (chegou, só não se sabe o que diz);
 * - 5xx sem um código de recusa certa;
 * - qualquer outra exceção (bug no caminho da resposta).
 *
 * `SessionGoneError` não: a sessão acabou antes de o pedido sair.
 */
export function isUnconfirmedReplay(err: unknown): boolean {
  if (err instanceof SessionGoneError) return false
  if (!(err instanceof ApiError)) return true
  if (err.kind === 'timeout' || err.kind === 'network' || err.kind === 'unreadable') return true
  if (err.status !== undefined && err.status >= 500) {
    return !CERTAIN_REFUSAL_CODES.has(err.code ?? '')
  }
  return false
}

/** A frase segura do erro do POST, com o caso incerto acima. */
export function replayErrorMessage(err: unknown): string {
  return isUnconfirmedReplay(err) ? UNCONFIRMED_REPLAY_MESSAGE : normalizeError(err).message
}
