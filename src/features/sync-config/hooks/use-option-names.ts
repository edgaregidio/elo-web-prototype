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
 * Cada id tem a sua entrada no cache (`syncConfig.name`), que este hook
 * OBSERVA sem nunca buscá-la sozinha (`skipToken`): um nome gravado por
 * qualquer parte da tela — outra seção, ou o item recém-escolhido no
 * seletor — aparece aqui na hora, e a entrada vive enquanto alguém a mostra.
 *
 * Só os ids ainda sem nome vão à API, numa consulta de lote dividida em
 * pedaços de {@link NAME_LOOKUP_CHUNK} feitos em paralelo. Um id que o
 * backend não conhece (ainda não espelhado no Elo) não ganha entrada:
 * continua sem nome e volta a ser perguntado quando a consulta de lote é
 * refeita (foco na janela, nova montagem), em vez de ficar marcado como
 * desconhecido para sempre.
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
    const name = perId[index]?.data
    if (typeof name === 'string') names.set(id, name)
    else missing.push(id)
  })

  // A chave é o conjunto INTEIRO, não só os que faltam: ela não muda quando
  // os nomes chegam, então um id desconhecido não dispara uma segunda
  // consulta só por ter sobrado sozinho. Acrescentar um id muda a chave, e
  // a consulta busca só o que falta naquele momento.
  useQuery({
    queryKey: queryKeys.syncConfig.names(dimension, unique, partner),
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
      for (const page of pages) {
        for (const item of page.items) rememberOptionName(queryClient, dimension, item, partner)
      }
      return missing.length
    },
    // `missing` muda a cada render; a consulta fica ligada enquanto faltar nome.
    enabled: missing.length > 0,
  })

  return names
}
