import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { CreateUserInput, PermissionGrant, UpdateUserInput, User } from '../types/user.types'

export interface ListUsersParams {
  role?: string
  establishment?: string
  active?: boolean
  pagana?: boolean
  search?: string
  sort?: string
  limit?: number
  offset?: number
}

export async function listUsers(params: ListUsersParams = {}): Promise<PageResult<User>> {
  const searchParams = new URLSearchParams()
  if (params.role) searchParams.set('role', params.role)
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.active !== undefined) searchParams.set('active', String(params.active))
  if (params.pagana !== undefined) searchParams.set('pagana', String(params.pagana))
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<User> | User[]>(
    `/users${queryStr ? `?${queryStr}` : ''}`,
  )

  if (!response) {
    return {
      items: [],
      total: 0,
      limit: params.limit ?? 50,
      offset: params.offset ?? 0,
    }
  }

  if (Array.isArray(response)) {
    return {
      items: response,
      total: response.length,
      limit: params.limit ?? response.length,
      offset: params.offset ?? 0,
    }
  }

  return {
    items: response.items ?? [],
    total: response.total ?? 0,
    limit: response.limit ?? params.limit ?? 50,
    offset: response.offset ?? params.offset ?? 0,
  }
}

export function getUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`)
}

export function createUser(input: CreateUserInput): Promise<User> {
  return apiRequest<User>('/users', {
    method: 'POST',
    body: input,
  })
}

export function updateUser(id: string, input: UpdateUserInput): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    method: 'PATCH',
    body: input,
  })
}

export function grantUserProfile(id: string, profileId: string): Promise<PermissionGrant[]> {
  return apiRequest<PermissionGrant[]>(`/users/${id}/grants/from-profile`, {
    method: 'POST',
    body: { profileId },
  })
}

export function deactivateUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    method: 'DELETE',
  })
}
