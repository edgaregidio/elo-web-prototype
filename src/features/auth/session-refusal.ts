import { AUTH_ERROR_CODES, ApiError } from '../../lib/api/api-error'
import type { OwnSessionEndReason, SessionEndReason } from './storage/token-store'

/**
 * Os `code`s do 401 com que o voucher-api recusa uma sessão que não é mais a
 * atual — no refresh, no `/auth/me` e no guard (PP-180). A fonte é
 * `refuseSession` em `apps/voucher-api/src/access/session-state.ts`
 * (pagana-catalog-apps, #371). Casa só pelo `code` (lido por `ApiError`, como
 * todo `code` da web), nunca pelo texto em inglês de `message`, que o backend
 * pode reescrever. Sem `code`, não há prova: o caminho do refresh decide.
 *
 * **O `code` sozinho NÃO diz o motivo**: fora de uma escrita própria, o
 * `SESSION_REVOKED` (no 401 de uma requisição ou no refresh) encerra com o
 * aviso neutro próprio `session_revoked` (PP-295: "permissões ou dados da
 * conta mudaram", sem afirmar qual), e o resto da recusa comum continua
 * encerrando como "expirou":
 * - `SESSION_REVOKED` sai de QUALQUER subida do `tokenVersion`: troca de
 *   senha em outro dispositivo, senha definida ou exigida pelo admin,
 *   redefinição por e-mail, grants, vínculos, estabelecimento, `pagana`;
 * - `SESSION_INACTIVE` sai para conta desativada, mas também para conta
 *   inexistente, token restrito (`scope`) e conta marcada para trocar a senha
 *   (`mustChangePassword`, `AccessService.refresh`).
 * Só a escrita da própria conta tem contexto para rotular a recusa que vem
 * logo depois dela (`ownWriteEndReason`).
 */
export const SESSION_REFUSAL_CODES = {
  revoked: AUTH_ERROR_CODES.SESSION_REVOKED,
  inactive: AUTH_ERROR_CODES.SESSION_INACTIVE,
} as const

/** O 401 é uma das recusas de sessão de `refuseSession` — prova de que ela acabou? */
export function isSessionRefusalProof(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.status === 401 &&
    (error.code === SESSION_REFUSAL_CODES.revoked || error.code === SESSION_REFUSAL_CODES.inactive)
  )
}

/**
 * O motivo do fim depois de uma escrita da PRÓPRIA conta, pela recusa que veio
 * logo em seguida e pelo que a escrita mandou:
 * - recusa de `refuseSession` (prova), com o PATCH ACEITO → `deactivated` se
 *   ele mandou `active: false`, senão `access_changed`;
 * - prova com a resposta da escrita PERDIDA → `deactivated` só se o PATCH
 *   mandou `active: false` E a recusa é `SESSION_INACTIVE` (a conta está
 *   mesmo inativa); senão o cauteloso `access_may_have_changed` — com
 *   `SESSION_REVOKED` a conta continua ativa, e não se sabe o que a escrita mudou;
 * - qualquer outra recusa (refresh token vencido, assinatura, 403…) →
 *   `expired`, o aviso de sempre.
 */
export function ownWriteEndReason(
  error: unknown,
  { deactivates, outcomeLost }: { deactivates: boolean; outcomeLost: boolean },
): OwnSessionEndReason | Extract<SessionEndReason, 'expired'> {
  if (!isSessionRefusalProof(error)) return 'expired'
  if (!outcomeLost) return deactivates ? 'deactivated' : 'access_changed'
  const inactive = error.code === SESSION_REFUSAL_CODES.inactive
  return deactivates && inactive ? 'deactivated' : 'access_may_have_changed'
}
