import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Ids por requisição de nomes — abaixo do teto de `limit` das listagens da API. */
export const NAME_LOOKUP_CHUNK = 50

/**
 * Grava o nome de um id no cache POR ID. Esses registros não expiram
 * (`gcTime: Infinity`): ninguém os observa diretamente, e expirar um nome com
 * a tela aberta o faria piscar como "nome indisponível" até a nova consulta.
 */
function storeName(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  id: string,
  name: string | null,
  partner?: string,
) {
  queryClient.setQueryDefaults(queryKeys.syncConfig.nameAll(), { gcTime: Infinity })
  queryClient.setQueryData(queryKeys.syncConfig.name(dimension, id, partner), name)
}

/** O operador acabou de escolher o item: o nome já é conhecido, sem consulta. */
export function rememberOptionName(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  item: SyncConfigOption,
  partner?: string,
) {
  storeName(queryClient, dimension, item.id, item.name, partner)
}

/**
 * Nomes dos ids que já estão no documento. Só os ids AINDA sem nome no cache
 * vão à API, em lotes de {@link NAME_LOOKUP_CHUNK}: acrescentar um id não
 * reconsulta a lista inteira, e duas partes da tela que mostram o mesmo id
 * reaproveitam a mesma resposta.
 *
 * Devolve id → nome; um id que o backend não conhece (ainda não espelhado
 * no Elo) ou cuja consulta falhou fica fora do mapa, e quem exibe mostra o
 * id cru.
 */
export function useOptionNames(
  dimension: SyncConfigOptionDimension,
  ids: readonly string[],
  partner?: string,
): Map<string, string> {
  const queryClient = useQueryClient()
  const unique = [...new Set(ids)].sort()
  const cached = (id: string) =>
    queryClient.getQueryData<string | null>(queryKeys.syncConfig.name(dimension, id, partner))
  const missing = unique.filter((id) => cached(id) === undefined)

  // O resultado em si mora no cache por id; esta consulta só existe para
  // buscar o lote e provocar o novo render quando ele chega.
  useQuery({
    queryKey: queryKeys.syncConfig.names(dimension, missing, partner),
    queryFn: async () => {
      for (let start = 0; start < missing.length; start += NAME_LOOKUP_CHUNK) {
        const chunk = missing.slice(start, start + NAME_LOOKUP_CHUNK)
        const page = await listSyncConfigOptions(dimension, {
          ids: chunk,
          partner,
          limit: chunk.length,
        })
        const found = new Map(page.items.map((item) => [item.id, item.name]))
        // `null` para o id que não voltou: desconhecido, e não "ainda não perguntado".
        for (const id of chunk)
          storeName(queryClient, dimension, id, found.get(id) ?? null, partner)
      }
      return missing.length
    },
    enabled: missing.length > 0,
  })

  const names = new Map<string, string>()
  for (const id of unique) {
    const name = cached(id)
    if (name) names.set(id, name)
  }
  return names
}
