import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listPermissionCategories } from '../api/permissions-api'

/**
 * As categorias do catálogo (só apresentação: uma categoria não concede
 * nada). Se a rota falhar, quem agrupa recebe `undefined` e mostra a lista
 * num grupo só — a tela nunca depende disto para abrir (PP-473 AC3).
 */
export function usePermissionCategories(enabled = true) {
  return useQuery({
    queryKey: queryKeys.permissions.categories(),
    queryFn: () => listPermissionCategories(),
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}
