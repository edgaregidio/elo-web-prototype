import type { PermissionFlag } from './permissions.catalog'
import { getFirstAllowedRoute as firstRoute } from './route-permissions'

export function getFirstAllowedRoute(hasPermission: (p: PermissionFlag) => boolean): string {
  return firstRoute((requirement) => {
    if (typeof requirement === 'string') return hasPermission(requirement)
    if ('any' in requirement) return requirement.any.some(hasPermission)
    if ('all' in requirement) return requirement.all.every(hasPermission)
    return false
  })
}
