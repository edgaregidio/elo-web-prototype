import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listPermissions } from '../api/permissions-api'
import type { PermissionFlag } from '../permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../permissions/permission-requirement'

export interface PermissionsCatalog {
  definitions: RemotePermissionDefinition[]
  byName: ReadonlyMap<PermissionFlag, RemotePermissionDefinition>
}

/**
 * Referência estável: o TanStack só reexecuta o `select` quando os dados
 * mudam, então o Map é montado uma vez por resposta, não a cada render.
 */
function toCatalog(definitions: RemotePermissionDefinition[]): PermissionsCatalog {
  return { definitions, byName: new Map(definitions.map((d) => [d.name, d])) }
}

/** Shared cache for the backend-owned permission vocabulary and metadata. */
export function usePermissionsCatalog(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.permissions.list(),
    queryFn: listPermissions,
    select: toCatalog,
    enabled,
  })
}
