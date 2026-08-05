import { apiRequest } from '../../../lib/api/api-client'
import type { CreateUserInput, UpdateUserInput, User } from '../types/user.types'

export async function listUsers(): Promise<User[]> {
  const response = await apiRequest<User[] | { items: User[] }>('/users')
  return Array.isArray(response) ? response : (response?.items ?? [])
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

export function deactivateUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    method: 'DELETE',
  })
}
