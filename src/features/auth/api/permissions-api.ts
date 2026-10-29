import { apiRequest } from '../../../lib/api/api-client'
import { PERMISSION_FLAGS } from '../permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../permissions/permission-requirement'

/**
 * The backend is the source of permission names, scopes and monetary metadata.
 * A flag this web build does not know yet is dropped (the UI never checks it),
 * so a new backend flag does not lock everyone out until the next deploy.
 */
export async function listPermissions(): Promise<RemotePermissionDefinition[]> {
  const permissions = await apiRequest<RemotePermissionDefinition[]>('/permissions')
  const known = new Set<string>(PERMISSION_FLAGS)
  const unknown = permissions
    .map((permission) => permission.name)
    .filter((name) => !known.has(name))
  if (unknown.length > 0 && import.meta.env.DEV) {
    console.warn(
      `A API retornou flags de permissão desconhecidas (ignoradas): ${unknown.join(', ')}`,
    )
  }
  return permissions.filter((permission) =>
    known.has(permission.name),
  ) as RemotePermissionDefinition[]
}
