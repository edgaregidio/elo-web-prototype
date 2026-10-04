import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOptionDimension } from '../types/sync-config.types'

/**
 * Nomes dos ids que já estão no documento, numa consulta só por dimensão.
 * Devolve um mapa id → nome; um id sem nome (ainda não espelhado no Elo,
 * ou a consulta falhou) fica fora do mapa e quem exibe mostra o id cru.
 */
export function useOptionNames(
  dimension: SyncConfigOptionDimension,
  ids: readonly string[],
  partner?: string,
): Map<string, string> {
  const sortedIds = useMemo(() => [...ids].sort(), [ids])
  const query = useQuery({
    queryKey: queryKeys.syncConfig.names(dimension, sortedIds, partner),
    queryFn: () =>
      listSyncConfigOptions(dimension, { ids: sortedIds, partner, limit: sortedIds.length }),
    enabled: sortedIds.length > 0,
    // Acrescentar um id não deve apagar, enquanto a nova consulta corre, os
    // nomes dos que já estavam na tela.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  })

  return useMemo(() => {
    const map = new Map<string, string>()
    for (const item of query.data?.items ?? []) map.set(item.id, item.name)
    return map
  }, [query.data])
}
