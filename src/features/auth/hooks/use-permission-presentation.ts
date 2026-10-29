import { useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import { usePermissionsCatalog } from './use-permissions-catalog'
import { usePermissionCategories } from './use-permission-categories'
import {
  groupPermissions,
  indexCatalog,
  isGrantable,
  namedPermissionLabel,
  permissionChannel,
  permissionIncludes,
  permissionLabel,
  type CatalogIndex,
  type PermissionChannel,
  type PermissionGroup,
  type PermissionName,
  type RemotePermissionDefinition,
} from '../permissions/permission-catalog'

export interface PermissionPresentation {
  catalog: CatalogIndex
  /** As concedíveis hoje, na ordem da API (PP-474 muda `isGrantable`). */
  grantable: readonly PermissionName[]
  grantableSet: ReadonlySet<PermissionName>
  labelOf: (name: PermissionName) => string
  /** O rótulo, ou `undefined` quando só sobraria o código (mensagens de erro). */
  namedLabelOf: (name: PermissionName) => string | undefined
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
    const grantable = definitions.filter(isGrantable).map((definition) => definition.name)
    return {
      catalog,
      grantable,
      grantableSet: new Set(grantable),
      labelOf: (name) => permissionLabel(name, catalog),
      namedLabelOf: (name) => namedPermissionLabel(name, catalog),
      includesOf: (name) => permissionIncludes(name, catalog),
      channelOf: (name, grantChannel) => permissionChannel(name, catalog, grantChannel),
      group: (names) => groupPermissions(names, catalog, categories),
    }
  }, [definitions, categories])
}
