import { useMemo } from 'react'
import { useAuth } from '../context/use-auth'
import { usePermissionsCatalog } from './use-permissions-catalog'
import { usePermissionCategories } from './use-permission-categories'
import {
  groupPermissions,
  indexCatalog,
  type CatalogIndex,
  type PermissionChannel,
  type PermissionGroup,
  type PermissionName,
  type RemotePermissionDefinition,
} from '../permissions/permission-catalog'
import { LEGACY_PERMISSION_LABELS } from '../permissions/legacy-permission-labels'

/**
 * O rótulo de uma permissão, numa ordem só: rótulo pt-BR da legada → o
 * `description` da API (nas v2 é o rótulo pt-BR do Anexo B) → o próprio nome.
 * Nunca some: um nome desconhecido aparece cru, não em branco.
 */
export function permissionLabel(name: PermissionName, catalog?: CatalogIndex): string {
  return LEGACY_PERMISSION_LABELS[name] ?? (catalog?.get(name)?.description || name)
}

/**
 * O que a permissão é, em pt-BR: numa v2, nada além do rótulo; numa legada,
 * as v2 que ela inclui (`replacedBy`), com os rótulos que a API serve. Uma
 * legada sem `replacedBy` (API antiga) ou desconhecida cai no `description`
 * da API quando ele não foi usado como rótulo.
 */
export function permissionIncludes(
  name: PermissionName,
  catalog: CatalogIndex,
): string | undefined {
  const definition = catalog.get(name)
  if (!definition) return undefined
  const included = (definition.replacedBy ?? [])
    .map((key) => catalog.get(key)?.description)
    .filter((label): label is string => Boolean(label))
  if (included.length > 0) return `Inclui: ${included.join('; ')}.`
  if (LEGACY_PERMISSION_LABELS[name] === undefined) return undefined
  return definition.description || undefined
}

/**
 * O canal de uma permissão: catálogo da API → canal da própria concessão →
 * nada. Informativo só (ADR-0034 D6): nunca restringe.
 */
export function permissionChannel(
  name: PermissionName,
  catalog: CatalogIndex,
  grantChannel?: PermissionChannel,
): PermissionChannel | undefined {
  return catalog.get(name)?.channel ?? grantChannel
}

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

// Um índice por resposta do catálogo (o array do cache é estável): as linhas
// que chamam o hook cada uma reaproveitam o mesmo Map.
const indexes = new WeakMap<readonly RemotePermissionDefinition[], CatalogIndex>()
function cachedIndex(definitions: readonly RemotePermissionDefinition[]): CatalogIndex {
  let index = indexes.get(definitions)
  if (!index) {
    index = indexCatalog(definitions)
    indexes.set(definitions, index)
  }
  return index
}

/** A apresentação ligada aos catálogos em cache (permissões e categorias). */
export function usePermissionPresentation(): PermissionPresentation {
  // O mesmo portão de `usePermission`: sem vínculo ativo, as duas rotas
  // respondem 403 NO_ACTIVE_MEMBERSHIP, e não adianta pedir.
  const { user, noActiveMembership } = useAuth()
  const enabled = Boolean(user) && !noActiveMembership
  const definitions = usePermissionsCatalog(enabled).data ?? NO_DEFINITIONS
  const categories = usePermissionCategories(enabled).data
  return useMemo(() => {
    const catalog = cachedIndex(definitions)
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
