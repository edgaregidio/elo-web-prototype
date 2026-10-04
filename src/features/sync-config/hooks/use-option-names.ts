import {
  skipToken,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Ids por requisição de nomes — abaixo do teto de `limit` das listagens da API. */
export const NAME_LOOKUP_CHUNK = 50

/** O operador acabou de escolher o item: o nome já é conhecido, sem consulta. */
export function rememberOptionName(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  item: SyncConfigOption,
  partner?: string,
) {
  queryClient.setQueryData(queryKeys.syncConfig.name(dimension, item.id, partner), item.name)
}

/**
 * Nomes dos ids que já estão no documento.
 *
 * Cada id tem a sua entrada no cache (`syncConfig.name`): o nome, ou `null`
 * para "o backend não conhece" (ainda não espelhado no Elo). Este hook as
 * OBSERVA sem nunca buscá-las sozinho (`skipToken`): um nome gravado por
 * qualquer parte da tela — outra seção, ou o item recém-escolhido no
 * seletor — aparece aqui na hora.
 *
 * Só os ids SEM entrada vão à API, numa consulta de lote dividida em
 * pedaços de {@link NAME_LOOKUP_CHUNK} feitos em paralelo. Como o
 * desconhecido também ganha entrada, nem a chegada dos nomes nem uma edição
 * da lista o perguntam de novo. Ele volta a ser perguntado numa visita
 * seguinte: a entrada sai do cache alguns minutos depois de ninguém mais a
 * mostrar (`gcTime` padrão).
 *
 * Devolve id → nome; quem exibe mostra o id cru para o que faltar.
 */
export function useOptionNames(
  dimension: SyncConfigOptionDimension,
  ids: readonly string[],
  partner?: string,
): Map<string, string> {
  const queryClient = useQueryClient()
  const unique = [...new Set(ids)].sort()

  const perId = useQueries({
    queries: unique.map((id) => ({
      queryKey: queryKeys.syncConfig.name(dimension, id, partner),
      queryFn: skipToken,
    })),
  })

  const names = new Map<string, string>()
  const missing: string[] = []
  unique.forEach((id, index) => {
    const entry = perId[index]?.data
    if (typeof entry === 'string') names.set(id, entry)
    else if (entry === undefined) missing.push(id)
  })

  useQuery({
    queryKey: queryKeys.syncConfig.names(dimension, missing, partner),
    queryFn: async () => {
      const chunks: string[][] = []
      for (let start = 0; start < missing.length; start += NAME_LOOKUP_CHUNK) {
        chunks.push(missing.slice(start, start + NAME_LOOKUP_CHUNK))
      }
      const pages = await Promise.all(
        chunks.map((chunk) =>
          listSyncConfigOptions(dimension, { ids: chunk, partner, limit: chunk.length }),
        ),
      )
      const found = new Map<string, string>()
      for (const page of pages) for (const item of page.items) found.set(item.id, item.name)
      for (const id of missing) {
        queryClient.setQueryData(
          queryKeys.syncConfig.name(dimension, id, partner),
          found.get(id) ?? null,
        )
      }
      return missing.length
    },
    enabled: missing.length > 0,
  })

  return names
}
