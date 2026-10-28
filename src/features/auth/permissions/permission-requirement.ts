import type { PermissionFlag } from './permissions.catalog'

/**
 * A single vocabulary for routes, menus, table fields and action buttons.
 *
 * `anyOf`/`allOf` (PP-345) compõem REQUISITOS, não só flags — o que deixa
 * escrever "superadmin Pagana COM a flag X, OU a flag Y" num valor só, que é o
 * portão de `/sync-config` (o recorte global exige as duas primeiras; a
 * política, só a terceira). Um único predicado alimenta a guarda da rota, o
 * menu e a página de chegada (`route-permissions.ts`).
 */
export type PermissionRequirement =
  | PermissionFlag
  | { any: PermissionFlag[] }
  | { all: PermissionFlag[] }
  | { pagana: true }
  | { anyOf: PermissionRequirement[] }
  | { allOf: PermissionRequirement[] }
  | { exposesMonetaryTotals: true }

/** Shape returned by `GET /permissions`. The API owns this vocabulary. */
export interface RemotePermissionDefinition {
  name: PermissionFlag
  scope: 'gav' | 'partner'
  channel: 'web' | 'app' | 'both'
  exposesMonetaryTotals: boolean
  description: string
  /** PP-170: as permissões sem as quais esta não vale (vazio na maioria). */
  requires?: PermissionFlag[]
}

export function canUseRequirement(
  requirement: PermissionRequirement,
  user: { permissions: string[]; pagana?: boolean } | null | undefined,
  catalog: ReadonlyMap<PermissionFlag, RemotePermissionDefinition>,
): boolean {
  if (typeof requirement !== 'string' && 'pagana' in requirement) {
    return requirement.pagana && Boolean(user?.pagana)
  }
  if (typeof requirement !== 'string' && 'exposesMonetaryTotals' in requirement) {
    if (!user) return false
    return user.permissions.some(
      (flag) => catalog.get(flag as PermissionFlag)?.exposesMonetaryTotals,
    )
  }
  if (typeof requirement !== 'string' && 'anyOf' in requirement) {
    return requirement.anyOf.some((inner) => canUseRequirement(inner, user, catalog))
  }
  if (typeof requirement !== 'string' && 'allOf' in requirement) {
    // Vazio NÃO libera: um `allOf: []` escrito por engano abriria a rota a todos.
    return (
      requirement.allOf.length > 0 &&
      requirement.allOf.every((inner) => canUseRequirement(inner, user, catalog))
    )
  }

  const hasCataloguedPermission = (flag: PermissionFlag): boolean => {
    return Boolean(user?.permissions.includes(flag) && catalog.has(flag))
  }

  if (typeof requirement === 'string') return hasCataloguedPermission(requirement)
  if ('any' in requirement) return requirement.any.some(hasCataloguedPermission)
  return requirement.all.every(hasCataloguedPermission)
}
