import { ApiError } from '../../lib/api/api-error'
import type { OwnSessionEndReason } from './storage/token-store'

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

/**
 * O motivo do fim, pela recusa da API depois de uma escrita da própria conta:
 * conta desativada → `deactivated`; revogada, ou qualquer outro texto →
 * `access_changed`.
 */
export function ownSessionEndReasonOf(error: unknown): OwnSessionEndReason {
  return error instanceof ApiError && error.serverMessage === SESSION_REFUSAL_MESSAGES.inactive
    ? 'deactivated'
    : 'access_changed'
}
