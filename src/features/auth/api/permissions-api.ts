import { apiRequest } from '../../../lib/api/api-client'
import type { RemotePermissionDefinition } from '../permissions/permission-requirement'

/** The backend is the source of labels, scopes and web/app channel policy. */
export function listPermissions(): Promise<RemotePermissionDefinition[]> {
  return apiRequest<RemotePermissionDefinition[]>('/permissions')
}
