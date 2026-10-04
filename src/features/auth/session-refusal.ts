import { ApiError } from '../../lib/api/api-error'
import type { SessionEndReason } from './storage/token-store'

/**
 * Os corpos do 401 com que o voucher-api recusa uma sessão que não é mais a
 * atual — no refresh, no `/auth/me` e no guard (PP-180). A fonte é
 * `refuseSession` em `apps/voucher-api/src/access/session-state.ts`
 * (pagana-catalog-apps), que documenta: os clientes casam por estes textos.
 * Mudou lá, muda aqui.
 */
export const SESSION_REFUSAL_MESSAGES = {
  /** `tokenVersion` do token ≠ o da conta: alguma escrita revogou a sessão. */
  revoked: 'Token has been revoked',
  /** Conta desativada (ou ausente): `active === false`. */
  inactive: 'Token is no longer valid',
} as const

/** Os motivos que uma recusa de sessão pode dar. */
export type RefusalEndReason = Extract<
  SessionEndReason,
  'access_changed' | 'deactivated' | 'expired'
>

/**
 * O motivo do fim, pelo corpo de uma recusa de sessão (refresh ou
 * `/auth/me`): só o 401 com um dos textos de `refuseSession` é prova —
 * revogada → `access_changed`, desativada → `deactivated`. Qualquer outra
 * recusa (refresh token vencido, assinatura inválida, 403, corpo sem texto)
 * → `expired`, o aviso de sempre.
 */
export function sessionEndReasonOf(error: unknown): RefusalEndReason {
  if (!(error instanceof ApiError) || error.status !== 401) return 'expired'
  if (error.serverMessage === SESSION_REFUSAL_MESSAGES.revoked) return 'access_changed'
  if (error.serverMessage === SESSION_REFUSAL_MESSAGES.inactive) return 'deactivated'
  return 'expired'
}
