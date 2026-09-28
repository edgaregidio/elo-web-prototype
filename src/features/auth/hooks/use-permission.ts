import { useAuth } from '../context/use-auth'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { CapabilityName } from '../types/auth.types'
import {
  canUseRequirement,
  type PermissionRequirement,
} from '../permissions/permission-requirement'
import { usePermissionsCatalog } from './use-permissions-catalog'

export function usePermission() {
  const { user } = useAuth()
  const userPermissions = user?.permissions ?? []
  const {
    data: definitions = [],
    isPending: isPermissionsCatalogLoading,
    isError: hasPermissionsCatalogError,
  } = usePermissionsCatalog(Boolean(user))
  const catalog = new Map(definitions.map((definition) => [definition.name, definition]))

  const hasPermission = (flag: PermissionFlag): boolean => {
    return canUseRequirement(flag, user, catalog)
  }

  const hasAnyPermission = (flags: PermissionFlag[]): boolean => {
    return canUseRequirement({ any: flags }, user, catalog)
  }

  const hasAllPermissions = (flags: PermissionFlag[]): boolean => {
    return canUseRequirement({ all: flags }, user, catalog)
  }

  const isPagana = Boolean(user?.pagana)

  // Sem o bloco `capabilities` (entre o restore do JWT e a resposta do
  // /auth/me), a resposta é FALSE: assumir true mostraria botões que a API
  // recusa com 409.
  const hasCapability = (name: CapabilityName): boolean => {
    return user?.capabilities?.[name] ?? false
  }

  const can = (requirement: PermissionRequirement): boolean => {
    return canUseRequirement(requirement, user, catalog)
  }

  const canViewMonetaryTotals = definitions.some(
    (definition) => definition.exposesMonetaryTotals && userPermissions.includes(definition.name),
  )

  return {
    user,
    isPagana,
    permissions: userPermissions,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasCapability,
    can,
    canViewMonetaryTotals,
    isPermissionsCatalogLoading,
    hasPermissionsCatalogError,
  }
}
