import type { PermissionFlag } from './permissions.catalog'

/** A single vocabulary for routes, menus, table fields and action buttons. */
export type PermissionRequirement =
  PermissionFlag | { any: PermissionFlag[] } | { all: PermissionFlag[] } | { pagana: true }

/** Shape returned by `GET /permissions`. The API owns this vocabulary. */
export interface RemotePermissionDefinition {
  name: PermissionFlag
  scope: 'gav' | 'partner'
  channel: 'web' | 'app' | 'both'
  exposesMonetaryTotals: boolean
  description: string
}

export function canUseRequirement(
  requirement: PermissionRequirement,
  user: { permissions: string[]; pagana?: boolean } | null | undefined,
  catalog: ReadonlyMap<PermissionFlag, RemotePermissionDefinition>,
): boolean {
  if (typeof requirement !== 'string' && 'pagana' in requirement) {
    return requirement.pagana && Boolean(user?.pagana)
  }

  const hasCataloguedPermission = (flag: PermissionFlag): boolean => {
    return Boolean(user?.permissions.includes(flag) && catalog.has(flag))
  }

  if (typeof requirement === 'string') return hasCataloguedPermission(requirement)
  if ('any' in requirement) return requirement.any.some(hasCataloguedPermission)
  return requirement.all.every(hasCataloguedPermission)
}
