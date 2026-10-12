import type { BadgeTone } from '../../components/list/StatusBadge'
import type { PasswordStatusFilter } from './api/users-api'
import type { User } from './types/user.types'

export type PasswordState = 'temporary' | 'required' | 'expired' | null

/**
 * Classifica o estado de senha de UM usuário para o badge da lista (PP-294).
 *
 * - `'temporary'`: tem senha temporária que ainda não venceu.
 * - `'required'`: precisa trocar a senha e nunca recebeu uma temporária
 *   (`temporaryPasswordExpiresAt` null).
 * - `'expired'`: recebeu uma temporária e ela venceu sem ser trocada.
 * - `null`: nenhum dos três, OU o caso não pode ser decidido agora.
 *
 * Mutuamente exclusivos por construção e alinhados ao filtro
 * `?passwordStatus=` da API (`UsersService.passwordStatusClause`):
 * `temporary` é `mustChangePassword` com `temporaryPasswordExpiresAt` no
 * futuro, `required` é `mustChangePassword` com `temporaryPasswordExpiresAt`
 * null. A temporária vencida não cai em nenhum dos dois filtros, por isso tem
 * badge próprio e nenhuma opção no filtro — refaça os dois juntos se um mudar.
 *
 * **Sem relógio do servidor** (PP-243): o vencimento vem de
 * `temporaryPasswordExpiresInSeconds`, o restante já calculado pela API no
 * instante da resposta, somado a `receivedAtMs` (o `dataUpdatedAt` da
 * consulta da lista). `nowMs` é o relógio local, lido uma vez por página
 * (`usePageNowMs`), não um timer por linha — ao contrário do selo da tela do
 * usuário (`UserPasswordActions`), que acompanha uma linha só. Comparar dois
 * instantes do MESMO relógio local dispensa saber a hora do servidor.
 *
 * `nowMs: null` (antes do primeiro tique da página) só impede a resposta
 * quando ela depende da hora; `'required'` não depende (revisão da PR #119,
 * achado 3). Segundos ausentes ou ilegíveis com uma validade preenchida são
 * `null` (sem badge), não um palpite: a resposta da API sempre traz os dois
 * juntos (revisão da PR #119, achado 4).
 */
export function passwordState(
  user: User,
  nowMs: number | null,
  receivedAtMs: number,
): PasswordState {
  if (!user.mustChangePassword) return null
  if (!user.temporaryPasswordExpiresAt) return 'required'
  const seconds = user.temporaryPasswordExpiresInSeconds
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null
  if (nowMs === null) return null
  return temporaryDeadlineMs(seconds, receivedAtMs) > nowMs ? 'temporary' : 'expired'
}

/** Instante local em que a temporária vence, dado o restante da resposta. */
export function temporaryDeadlineMs(expiresInSeconds: number, receivedAtMs: number): number {
  return receivedAtMs + Math.max(0, expiresInSeconds) * 1000
}

export const PASSWORD_STATE_LABEL: Record<Exclude<PasswordState, null>, string> = {
  temporary: 'Senha temporária',
  required: 'Troca pendente',
  expired: 'Temporária vencida',
}

export const PASSWORD_STATE_TONE: Record<Exclude<PasswordState, null>, BadgeTone> = {
  temporary: 'slate',
  required: 'amber',
  expired: 'red',
}

/** Opções do filtro da lista: só os valores que a API aceita em `?passwordStatus=`. */
export const PASSWORD_STATUS_FILTER_LABEL: Record<PasswordStatusFilter, string> = {
  temporary: PASSWORD_STATE_LABEL.temporary,
  required: PASSWORD_STATE_LABEL.required,
}
