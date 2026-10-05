import type { Role } from '../roles/types/role.types'
import type { User } from './types/user.types'

export function resolveRoleId(
  user: Pick<User, 'roleId' | 'role'> | undefined,
  roles: readonly Pick<Role, 'id' | 'name'>[] = [],
): string {
  if (!user) return ''
  if (user.roleId) return user.roleId
  if (typeof user.role === 'object' && user.role !== null) return user.role.id
  return roles.find((role) => role.id === user.role || role.name === user.role)?.id ?? ''
}
