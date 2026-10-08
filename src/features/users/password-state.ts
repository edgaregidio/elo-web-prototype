import type { BadgeTone } from '../../components/list/StatusBadge'
import type { User } from './types/user.types'

export type PasswordState = 'temporary' | 'required' | null

/**
 * Classifica o estado de senha de UM usuário para o badge da lista (PP-294).
 *
 * `'temporary'`: tem senha temporária que ainda não venceu. `'required'`:
 * precisa trocar a senha e não tem uma temporária cobrindo isso agora —
 * nunca teve, ou a que tinha já venceu. `null`: nenhum dos dois, OU o caso
 * não pode ser decidido agora (ver `nowMs` abaixo).
 *
 * Mutuamente exclusivos por construção, mesmo critério do filtro
 * `?passwordStatus=` da API (`UsersService.passwordStatusClause`) — refaça os
 * dois juntos se um mudar.
 *
 * `nowMs` vem de fora (o relógio do servidor, `useServerClockOffset`) para a
 * lista calcular uma vez por página em vez de cada linha correr seu próprio
 * timer — ao contrário do selo da tela do usuário (`UserPasswordActions`),
 * que acompanha o vencimento em tempo real porque é uma linha só.
 *
 * **`nowMs: null` (relógio do servidor ainda desconhecido) só impede a
 * resposta quando ela de fato depende da hora** — comparar `expiresAt` com
 * agora. `mustChangePassword` sem `temporaryPasswordExpiresAt` é `'required'`
 * em qualquer relógio (revisão da PR #119, achado 3): a tela do usuário
 * (`UserPasswordActions`) mostra "Troca de senha pendente" nesse caso
 * independentemente do offset, e esta função deve responder o mesmo.
 *
 * Uma `temporaryPasswordExpiresAt` ilegível é `null` (sem badge), não
 * `'required'` — a tela do usuário trata essa data como "validade
 * desconhecida", um terceiro estado que a lista não representa; `null` é a
 * opção que não finge saber (revisão da PR #119, achado 4). Esse caso não
 * deveria ocorrer de verdade: o servidor só manda timestamps válidos.
 */
export function passwordState(user: User, nowMs: number | null): PasswordState {
  if (!user.mustChangePassword) return null
  const expiresAt = user.temporaryPasswordExpiresAt
  if (!expiresAt) return 'required'
  const expiresMs = new Date(expiresAt).getTime()
  if (!Number.isFinite(expiresMs)) return null
  if (nowMs === null) return null
  return expiresMs > nowMs ? 'temporary' : 'required'
}

export const PASSWORD_STATE_LABEL: Record<Exclude<PasswordState, null>, string> = {
  temporary: 'Senha temporária',
  required: 'Troca pendente',
}

export const PASSWORD_STATE_TONE: Record<Exclude<PasswordState, null>, BadgeTone> = {
  temporary: 'slate',
  required: 'amber',
}
