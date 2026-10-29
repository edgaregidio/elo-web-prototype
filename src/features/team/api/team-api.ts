import { apiRequest } from '../../../lib/api/api-client'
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
