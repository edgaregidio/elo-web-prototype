import type { PermissionFlag } from './permissions.catalog'

/** A single vocabulary for routes, menus, table fields and action buttons. */
export type PermissionRequirement =
  PermissionFlag | { any: PermissionFlag[] } | { all: PermissionFlag[] } | { pagana: true }

export type PermissionChannel = 'web' | 'app' | 'both'

export interface RemotePermissionDefinition {
  name: PermissionFlag
  label: string
  scope: 'gav' | 'partner'
  channel: PermissionChannel
  exposesMonetaryTotals: boolean
  description: string
}

export function canUseRequirement(
  requirement: PermissionRequirement,
  user: { permissions: string[]; pagana?: boolean } | null | undefined,
  catalog: ReadonlyMap<PermissionFlag, Pick<RemotePermissionDefinition, 'channel'>>,
): boolean {
  if (typeof requirement !== 'string' && 'pagana' in requirement) {
    return requirement.pagana && Boolean(user?.pagana)
  }

  const hasWebPermission = (flag: PermissionFlag): boolean => {
    const channel = catalog.get(flag)?.channel
    return Boolean(user?.permissions.includes(flag) && (channel === 'web' || channel === 'both'))
  }

  if (typeof requirement === 'string') return hasWebPermission(requirement)
  if ('any' in requirement) return requirement.any.some(hasWebPermission)
  return requirement.all.every(hasWebPermission)
}
