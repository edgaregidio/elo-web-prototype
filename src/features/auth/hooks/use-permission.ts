import { useAuth } from '../context/use-auth'
import type { PermissionFlag } from '../permissions/permissions.catalog'

export function usePermission() {
  const { user } = useAuth()
  const userPermissions = user?.permissions ?? []

  const hasPermission = (flag: PermissionFlag): boolean => {
    return userPermissions.includes(flag)
  }

  const hasAnyPermission = (flags: PermissionFlag[]): boolean => {
    return flags.some((flag) => userPermissions.includes(flag))
  }

  const hasAllPermissions = (flags: PermissionFlag[]): boolean => {
    return flags.every((flag) => userPermissions.includes(flag))
  }

  const isPagana = Boolean(user?.pagana)

  return {
    user,
    isPagana,
    permissions: userPermissions,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
  }
}
