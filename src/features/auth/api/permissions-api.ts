import { apiRequest } from '../../../lib/api/api-client'
import { PERMISSION_FLAGS } from '../permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../permissions/permission-requirement'

/** The backend is the source of permission names, scopes and monetary metadata. */
export async function listPermissions(): Promise<RemotePermissionDefinition[]> {
  const permissions = await apiRequest<RemotePermissionDefinition[]>('/permissions')
  const known = new Set<string>(PERMISSION_FLAGS)
  const unknown = permissions
    .map((permission) => permission.name)
    .filter((name) => !known.has(name))
  if (unknown.length > 0) {
    console.warn(
      `A API retornou flags de permissão desconhecidas: ${unknown.join(', ')}`,
    )
  }
  return permissions.filter(
    (permission) => known.has(permission.name),
  ) as RemotePermissionDefinition[]
}
