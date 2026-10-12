import { apiRequest } from '../../../lib/api/api-client'
import type { Role } from '../types/role.types'

export function listRoles(): Promise<Role[]> {
  return apiRequest<Role[]>('/roles', { op: 'role.list' })
}
