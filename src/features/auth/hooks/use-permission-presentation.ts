import { useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import { usePermissionsCatalog } from './use-permissions-catalog'
import { usePermissionCategories } from './use-permission-categories'
import {
  groupPermissions,
  indexCatalog,
  permissionChannel,
  permissionIncludes,
  permissionLabel,
  type CatalogIndex,
  type PermissionChannel,
  type PermissionGroup,
  type PermissionName,
  type RemotePermissionDefinition,
} from '../permissions/permission-catalog'

export { permissionChannel, permissionIncludes, permissionLabel }

export interface PermissionPresentation {
  catalog: CatalogIndex
  definitions: readonly RemotePermissionDefinition[]
  labelOf: (name: PermissionName) => string
  includesOf: (name: PermissionName) => string | undefined
  channelOf: (
    name: PermissionName,
    grantChannel?: PermissionChannel,
  ) => PermissionChannel | undefined
  /** Agrupa pela ordem da API; sem categorias, um grupo único sem cabeçalho. */
  group: (names: readonly PermissionName[]) => PermissionGroup[]
}

const NO_DEFINITIONS: RemotePermissionDefinition[] = []

/** A apresentação ligada aos catálogos em cache (permissões e categorias). */
export function usePermissionPresentation(): PermissionPresentation {
  // O mesmo portão de `usePermission`: sem vínculo ativo, as duas rotas
  // respondem 403 NO_ACTIVE_MEMBERSHIP, e não adianta pedir.
  const { user, noActiveMembership } = useAuth()
  const enabled = Boolean(user) && !noActiveMembership
  const definitions = usePermissionsCatalog(enabled).data ?? NO_DEFINITIONS
  const categories = usePermissionCategories(enabled).data
  return useMemo(() => {
    const catalog = indexCatalog(definitions)
    return {
      catalog,
      definitions,
      labelOf: (name) => permissionLabel(name, catalog),
      includesOf: (name) => permissionIncludes(name, catalog),
      channelOf: (name, grantChannel) => permissionChannel(name, catalog, grantChannel),
      group: (names) => groupPermissions(names, catalog, categories),
    }
  }, [definitions, categories])
}
