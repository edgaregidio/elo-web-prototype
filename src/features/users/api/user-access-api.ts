import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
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

export interface PermissionGrant {
  permission: PermissionFlag
  channel: 'web' | 'app' | 'both'
  expiresAt: string | null
  grantedVia: string | null
  grantedBy: string
  effective: boolean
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

export function listBusinessUnits(companyId: string): Promise<PageResult<BusinessUnit>> {
  return page(`/companies/${companyId}/units?active=true&limit=100`)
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

export async function listUserGrants(userId: string): Promise<PermissionGrant[]> {
  return (await page<PermissionGrant>(`/users/${userId}/grants`)).items
}

export async function listUserMemberships(userId: string): Promise<UserMembership[]> {
  return (await page<UserMembership>(`/users/${userId}/memberships`)).items
}

export async function listUserCities(userId: string): Promise<UserCity[]> {
  return (await page<UserCity>(`/users/${userId}/cities`)).items
}

export function grantUserProfile(userId: string, profileId: string, expiresAt?: string) {
  return apiRequest<PermissionGrant[]>(`/users/${userId}/grants/from-profile`, {
    method: 'POST',
    body: { profileId, ...(expiresAt ? { expiresAt } : {}) },
  })
}

export function grantUserPermissions(
  userId: string,
  input: { permissions?: PermissionFlag[]; role?: string; expiresAt?: string },
) {
  return apiRequest<PermissionGrant[]>(`/users/${userId}/grants`, { method: 'POST', body: input })
}

export function revokeUserPermission(userId: string, permission: PermissionFlag) {
  return apiRequest<void>(`/users/${userId}/grants/${permission}`, { method: 'DELETE' })
}
