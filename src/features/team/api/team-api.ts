import { apiRequest } from '../../../lib/api/api-client'
import type { TemporaryPasswordResponse } from '../../users/types/user.types'
import type {
  CreateOperatorBody,
  ListTeamParams,
  TeamMember,
  TeamPage,
  UpdateOperatorBody,
} from '../types/team.types'

/**
 * PP-646. `GET /establishments/:id/users` (`canManageUsers`): só operadores do
 * estabelecimento, com busca, filtro `active` e paginação `limit`/`offset`.
 */
export function listTeam(establishmentId: string, params: ListTeamParams = {}): Promise<TeamPage> {
  const query = new URLSearchParams()
  if (params.search) query.set('search', params.search)
  if (params.active !== undefined) query.set('active', String(params.active))
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const queryString = query.toString()
  return apiRequest<TeamPage>(
    `/establishments/${encodeURIComponent(establishmentId)}/users${queryString ? `?${queryString}` : ''}`,
    { op: 'team.list' },
  )
}

/** PP-647. `POST /establishments/:id/users`: cria um `PARTNER_OPERATOR`. */
export function createOperator(
  establishmentId: string,
  body: CreateOperatorBody,
): Promise<TeamMember> {
  return apiRequest<TeamMember>(`/establishments/${encodeURIComponent(establishmentId)}/users`, {
    op: 'team.create',
    method: 'POST',
    body,
  })
}

const operatorPath = (establishmentId: string, userId: string) =>
  `/establishments/${encodeURIComponent(establishmentId)}/users/${encodeURIComponent(userId)}`

/**
 * PP-729. `GET /establishments/:id/users/:userId` (rota nova do PP-541): abre
 * o operador por id, sem depender do objeto da lista. 403 `TARGET_NOT_OPERATOR`
 * se o usuário não é operador do estabelecimento.
 */
export function getOperator(establishmentId: string, userId: string): Promise<TeamMember> {
  return apiRequest<TeamMember>(operatorPath(establishmentId, userId), { op: 'team.get' })
}

/** PP-729. `PATCH /establishments/:id/users/:userId`: devolve o operador atualizado. */
export function updateOperator(
  establishmentId: string,
  userId: string,
  body: UpdateOperatorBody,
): Promise<TeamMember> {
  return apiRequest<TeamMember>(operatorPath(establishmentId, userId), {
    op: 'team.update',
    method: 'PATCH',
    body,
  })
}

/**
 * PP-734. `POST …/password-reset` (204): o operador mantém a senha atual e a
 * troca no próximo login. 409 `TEMPORARY_PASSWORD_PENDING` se a senha atual já
 * é temporária.
 */
export function resetOperatorPassword(establishmentId: string, userId: string): Promise<void> {
  return apiRequest<void>(`${operatorPath(establishmentId, userId)}/password-reset`, {
    op: 'team.resetPassword',
    method: 'POST',
  })
}

/**
 * PP-734. `POST …/temporary-password`: a senha atual é substituída AGORA por uma
 * temporária. A resposta é a ÚNICA vez que ela existe em claro: quem chama
 * guarda só em estado local de componente, nunca em React Query, storage ou log.
 * 409 `USER_INACTIVE` em conta desativada; 429 por orçamento.
 */
export function temporaryOperatorPassword(
  establishmentId: string,
  userId: string,
): Promise<TemporaryPasswordResponse> {
  return apiRequest<TemporaryPasswordResponse>(
    `${operatorPath(establishmentId, userId)}/temporary-password`,
    { op: 'team.temporaryPassword', method: 'POST', cache: 'no-store' },
  )
}
