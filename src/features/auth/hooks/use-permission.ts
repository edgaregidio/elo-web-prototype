import { useAuth } from '../context/use-auth'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { CapabilityName } from '../types/auth.types'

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

  // Sem o bloco `capabilities` (entre o restore do JWT e a resposta do
  // /auth/me), a resposta é FALSE: assumir true mostraria botões que a API
  // recusa com 409.
  const hasCapability = (name: CapabilityName): boolean => {
    return user?.capabilities?.[name] ?? false
  }

  return {
    user,
    isPagana,
    permissions: userPermissions,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasCapability,
  }
}
