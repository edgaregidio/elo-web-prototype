import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listPermissions } from '../api/permissions-api'

/** Shared cache for the backend-owned permission vocabulary and metadata. */
export function usePermissionsCatalog(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.permissions.list(),
    queryFn: listPermissions,
    enabled,
    // This is deployment vocabulary, not live operational data. Keeping it
    // fresh for a session avoids unmounting a screen after a transient focus
    // or reconnect failure while cached definitions remain usable.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}
