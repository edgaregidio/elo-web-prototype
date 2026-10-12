import type { PermissionRequirement } from './permission-requirement'
import type { PermissionFlag } from './permissions.catalog'
import { getFirstAllowedRoute as firstRoute } from './route-permissions'

/**
 * Avalia um requisito só com flags. `{ pagana: true }` é falso aqui (o
 * adaptador não conhece a conta): uma rota que SÓ abre para superadmin nunca
 * é escolhida como página de chegada por este caminho — o que é conservador,
 * não errado. `anyOf`/`allOf` (PP-345) são avaliados recursivamente, para que
 * `/sync-config` seja alcançável por quem só tem a política.
 */
function satisfies(
  requirement: PermissionRequirement,
  hasPermission: (p: PermissionFlag) => boolean,
): boolean {
  if (typeof requirement === 'string') return hasPermission(requirement)
  if ('any' in requirement) return requirement.any.some(hasPermission)
  if ('all' in requirement) return requirement.all.every(hasPermission)
  if ('anyOf' in requirement) return requirement.anyOf.some((r) => satisfies(r, hasPermission))
  if ('allOf' in requirement) {
    return (
      requirement.allOf.length > 0 && requirement.allOf.every((r) => satisfies(r, hasPermission))
    )
  }
  return false
}

export function getFirstAllowedRoute(hasPermission: (p: PermissionFlag) => boolean): string {
  return firstRoute((requirement) => satisfies(requirement, hasPermission))
}
