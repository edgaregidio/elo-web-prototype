import { ApiError } from '../../lib/api/api-error'
import type { OwnSessionEndReason, SessionEndReason } from './storage/token-store'

/**
 * Os corpos do 401 com que o voucher-api recusa uma sessão que não é mais a
 * atual — no refresh, no `/auth/me` e no guard (PP-180). A fonte é
 * `refuseSession` em `apps/voucher-api/src/access/session-state.ts`
 * (pagana-catalog-apps). Mudou lá, muda aqui.
 *
 * **O texto sozinho NÃO diz o motivo**, e por isso o refresh comum continua
 * encerrando como "expirou":
 * - "Token has been revoked" sai de QUALQUER subida do `tokenVersion`: troca
 *   de senha em outro dispositivo, senha definida ou exigida pelo admin,
 *   redefinição por e-mail, grants, vínculos, estabelecimento, `pagana`;
 * - "Token is no longer valid" sai para conta desativada, mas também para
 *   conta inexistente, token restrito (`scope`) e conta marcada para trocar a
 *   senha (`mustChangePassword`, `AccessService.refresh`).
 * Só a escrita da própria conta tem contexto para rotular a recusa que vem
 * logo depois dela (`ownWriteEndReason`).
 */
export const SESSION_REFUSAL_MESSAGES = {
  revoked: 'Token has been revoked',
  noLongerValid: 'Token is no longer valid',
} as const

/** O 401 é uma das recusas de sessão de `refuseSession` — prova de que ela acabou? */
export function isSessionRefusalProof(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 401 &&
    (error.serverMessage === SESSION_REFUSAL_MESSAGES.revoked ||
      error.serverMessage === SESSION_REFUSAL_MESSAGES.noLongerValid)
  )
}

/**
 * O motivo do fim depois de uma escrita da PRÓPRIA conta, pela recusa que veio
 * logo em seguida e pelo que a escrita mandou:
 * - recusa de `refuseSession` (prova), com o PATCH ACEITO → `deactivated` se
 *   ele mandou `active: false`, senão `access_changed`;
 * - prova com a resposta da escrita PERDIDA → `deactivated` só se o PATCH
 *   mandou `active: false` E a recusa é "no longer valid" (a conta está
 *   mesmo inativa); senão o cauteloso `access_may_have_changed` — com
 *   "revoked" a conta continua ativa, e não se sabe o que a escrita mudou;
 * - qualquer outra recusa (refresh token vencido, assinatura, 403…) →
 *   `expired`, o aviso de sempre.
 */
export function ownWriteEndReason(
  error: unknown,
  { deactivates, outcomeLost }: { deactivates: boolean; outcomeLost: boolean },
): OwnSessionEndReason | Extract<SessionEndReason, 'expired'> {
  if (!isSessionRefusalProof(error)) return 'expired'
  if (!outcomeLost) return deactivates ? 'deactivated' : 'access_changed'
  const inactive =
    error instanceof ApiError && error.serverMessage === SESSION_REFUSAL_MESSAGES.noLongerValid
  return deactivates && inactive ? 'deactivated' : 'access_may_have_changed'
}
