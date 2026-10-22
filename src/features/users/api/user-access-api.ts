import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { PermissionGrant, PermissionGrantStatus } from '../types/user.types'
export type { PermissionGrant, PermissionGrantStatus } from '../types/user.types'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'

export interface Company {
  id: string
  name: string
  acronym: string | null
}

export interface BusinessUnit {
  id: string
  name: string
  companyId: string
  active: boolean | null
  activatable: boolean
  cityId: string | null
  city: UserCity | null
}

export interface UserMembership {
  companyId: string
  companyName: string
  allUnits: boolean
  unitIds: string[]
  active: boolean
}

export interface UserCity {
  id: string
  name: string
  uf: string
}

function page<T>(path: string): Promise<PageResult<T>> {
  return apiRequest<PageResult<T>>(path)
}

export function listCompanies(search?: string): Promise<PageResult<Company>> {
  const params = new URLSearchParams({ limit: '20' })
  if (search) params.set('search', search)
  return page(`/companies?${params}`)
}

async function allPages<T>(path: string): Promise<T[]> {
  const items: T[] = []
  let offset = 0
  while (true) {
    const separator = path.includes('?') ? '&' : '?'
    const response = await page<T>(`${path}${separator}limit=100&offset=${offset}`)
    if (response.offset !== offset || (!response.items.length && offset < response.total)) {
      throw new Error('A API não retornou a página de acesso solicitada.')
    }
    items.push(...response.items)
    offset += response.items.length
    if (offset >= response.total) return items
  }
}

export function listAllCompanies(): Promise<Company[]> {
  return allPages<Company>('/companies')
}

export async function listBusinessUnits(companyId: string): Promise<PageResult<BusinessUnit>> {
  const items = await allPages<BusinessUnit>(`/companies/${companyId}/units?active=true`)
  return { items, total: items.length, limit: items.length, offset: 0 }
}

export function setUserMembership(userId: string, companyId: string, unitIds: string[]) {
  return apiRequest(`/users/${userId}/memberships/${companyId}`, {
    method: 'PUT',
    body: { unitIds },
  })
}

export function removeUserMembership(userId: string, companyId: string) {
  return apiRequest<void>(`/users/${userId}/memberships/${companyId}`, {
    method: 'DELETE',
  })
}

export function setUserCities(userId: string, cityIds: string[]) {
  return apiRequest(`/users/${userId}/cities`, { method: 'PUT', body: { cityIds } })
}

export interface ListUserGrantsParams {
  /** Sem `status`, a API devolve as três situações (inclusive revogadas). */
  status?: PermissionGrantStatus
  /** ISO, inclusivo, sobre `createdAt`. */
  createdFrom?: string
  /** ISO, EXCLUSIVO, sobre `createdAt`. */
  createdTo?: string
  /** A API usa 50 por padrão e aceita até 200. */
  limit?: number
  offset?: number
  /** Padrão da API: `-createdAt` (mais recentes primeiro). */
  sort?: string
}

/**
 * Uma página de `GET /users/{id}/grants` (PP-288). Paginada e filtrada no
 * servidor: a lista traz também as concessões vencidas e revogadas (PP-384)
 * a menos que `status` restrinja — quem quer só as vigentes pede `ACTIVE`.
 */
export function listUserGrants(
  userId: string,
  params: ListUserGrantsParams = {},
): Promise<PageResult<PermissionGrant>> {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.createdFrom) query.set('createdFrom', params.createdFrom)
  if (params.createdTo) query.set('createdTo', params.createdTo)
  if (params.sort) query.set('sort', params.sort)
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const queryString = query.toString()
  return apiRequest<PageResult<PermissionGrant>>(
    `/users/${userId}/grants${queryString ? `?${queryString}` : ''}`,
    { op: 'user.listGrants' },
  )
}

export async function listUserMemberships(userId: string): Promise<UserMembership[]> {
  return allPages<UserMembership>(`/users/${userId}/memberships`)
}

export async function listUserCities(userId: string): Promise<UserCity[]> {
  return allPages<UserCity>(`/users/${userId}/cities`)
}

export function grantUserPermissions(
  userId: string,
  input: { permissions: PermissionFlag[]; expiresAt?: string },
) {
  return apiRequest<PermissionGrant[]>(`/users/${userId}/grants`, { method: 'POST', body: input })
}

export function revokeUserPermission(userId: string, permission: PermissionFlag, reason?: string) {
  // PP-384: revogação lógica — a concessão fica no histórico como `REVOKED`.
  // Revogar de novo (ou o que não existe) é 404; o token da conta cai (todas
  // as sessões dela são encerradas).
  // PP-362: o motivo é opcional (até 200 caracteres) e vai para a auditoria.
  const trimmed = reason?.trim()
  const query = trimmed ? `?${new URLSearchParams({ reason: trimmed })}` : ''
  return apiRequest<void>(`/users/${userId}/grants/${permission}${query}`, {
    op: 'user.revokeGrant',
    method: 'DELETE',
  })
}
