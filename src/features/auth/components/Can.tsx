import type { ReactNode } from 'react'
import { usePermission } from '../hooks/use-permission'
import type { PermissionFlag } from '../permissions/permissions.catalog'

interface CanProps {
  perform?: PermissionFlag | PermissionFlag[]
  requireAll?: boolean
  requirePagana?: boolean
  children: ReactNode
  fallback?: ReactNode
}

export function Can({
  perform,
  requireAll = false,
  requirePagana = false,
  children,
  fallback = null,
}: CanProps) {
  const { isPagana, hasPermission, hasAnyPermission, hasAllPermissions } = usePermission()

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

  return <>{children}</>
}
