import { StatusBadge } from '../../components/list/StatusBadge'
import { PASSWORD_STATE_LABEL, PASSWORD_STATE_TONE, passwordState } from './password-state'
import type { User } from './types/user.types'

/**
 * O badge de senha de UMA linha da lista (PP-294), extraído da célula pra ser
 * testável sozinho — ver `passwordState` pro critério completo, incluindo a
 * guarda de `nowMs: null` (revisão da PR #119, achado 6).
 */
export function PasswordStateBadge({
  user,
  nowMs,
  receivedAtMs,
}: {
  user: User
  nowMs: number | null
  receivedAtMs: number
}) {
  const state = passwordState(user, nowMs, receivedAtMs)
  if (!state) return null
  return <StatusBadge tone={PASSWORD_STATE_TONE[state]} label={PASSWORD_STATE_LABEL[state]} />
}
