import {
  skipToken,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Ids por requisição de nomes — abaixo do teto de `limit` das listagens da API. */
export const NAME_LOOKUP_CHUNK = 50

/** Depois de uma falha, a consulta de nomes tenta de novo neste intervalo, até este limite. */
const NAME_RETRY_MS = 30_000
const NAME_RETRY_LIMIT = 4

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
  // Identidade estável para o mesmo conjunto: o `combine` abaixo só é refeito
  // quando o conjunto ou alguma entrada muda, não a cada render.
  const idsKey = [...new Set(ids)].sort().join(',')
  const unique = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])
  const combine = useCallback(
    (results: UseQueryResult<unknown>[]) => {
      const found = new Map<string, string>()
      const absent: string[] = []
      results.forEach((result, index) => {
        const entry = result.data
        if (typeof entry === 'string') found.set(unique[index], entry)
        else if (entry === undefined) absent.push(unique[index])
      })
      return { names: found, missing: absent }
    },
    [unique],
  )

  const { names, missing } = useQueries({
    queries: unique.map((id) => ({
      queryKey: queryKeys.syncConfig.name(dimension, id, partner),
      queryFn: skipToken,
    })),
    combine,
  })

  useQuery({
    queryKey: queryKeys.syncConfig.names(dimension, missing, partner),
    queryFn: async () => {
      const chunks: string[][] = []
      for (let start = 0; start < missing.length; start += NAME_LOOKUP_CHUNK) {
        chunks.push(missing.slice(start, start + NAME_LOOKUP_CHUNK))
      }
      // Cada pedaço por si: um que falhe não descarta os nomes dos outros.
      const settled = await Promise.allSettled(
        chunks.map((chunk) =>
          listSyncConfigOptions(dimension, { ids: chunk, partner, limit: chunk.length }),
        ),
      )
      let failure: unknown = null
      settled.forEach((outcome, index) => {
        if (outcome.status === 'rejected') {
          failure = outcome.reason
          return
        }
        const found = new Map(outcome.value.items.map((item) => [item.id, item.name]))
        for (const id of chunks[index]) {
          queryClient.setQueryData(
            queryKeys.syncConfig.name(dimension, id, partner),
            found.get(id) ?? null,
          )
        }
      })
      // Os pedaços que falharam continuam sem entrada; o erro faz a consulta
      // tentar de novo (ver `refetchInterval`).
      if (failure) throw failure
      return missing.length
    },
    enabled: missing.length > 0,
    // Uma falha (rede, API fora) não deve deixar os nomes "indisponíveis"
    // até a próxima montagem: tenta de novo sozinha, sem pressa — e desiste
    // depois de algumas vezes, para um erro permanente não virar polling eterno.
    refetchInterval: (query) =>
      query.state.status === 'error' && query.state.errorUpdateCount < NAME_RETRY_LIMIT
        ? NAME_RETRY_MS
        : false,
  })

  return names
}
