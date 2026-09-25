import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listPermissions } from '../api/permissions-api'

/** Shared cache for the backend-owned permission vocabulary and metadata. */
export function usePermissionsCatalog(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.permissions.list(),
    queryFn: listPermissions,
    enabled,
  })
}
