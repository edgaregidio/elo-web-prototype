import type { ReactNode } from 'react'
import { usePermission } from '../hooks/use-permission'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { PermissionRequirement } from '../permissions/permission-requirement'
import type { CapabilityName } from '../types/auth.types'

interface CanProps {
  perform?: PermissionFlag | PermissionFlag[]
  requireAll?: boolean
  requirePagana?: boolean
  capability?: CapabilityName
  /** Preferred common requirement shape used by routes, menus and list metadata. */
  requirement?: PermissionRequirement
  children: ReactNode
  fallback?: ReactNode
}

export function Can({
  perform,
  requireAll = false,
  requirePagana = false,
  capability,
  requirement,
  children,
  fallback = null,
}: CanProps) {
  const { isPagana, hasPermission, hasAnyPermission, hasAllPermissions, hasCapability, can } =
    usePermission()

  if (requirement && !can(requirement)) return <>{fallback}</>

  if (requirePagana && !isPagana) {
    return <>{fallback}</>
  }

  if (perform) {
    const allowed = Array.isArray(perform)
      ? requireAll
        ? hasAllPermissions(perform)
        : hasAnyPermission(perform)
      : hasPermission(perform)

    if (!allowed) return <>{fallback}</>
  }

  // Checada por último por legibilidade: é a condição mais específica, o
  // filtro final depois que `requirePagana`/`perform` já decidiram o acesso
  // mais amplo -- não porque `hasCapability` tenha algum custo a evitar.
  if (capability && !hasCapability(capability)) {
    return <>{fallback}</>
  }

  return <>{children}</>
}
