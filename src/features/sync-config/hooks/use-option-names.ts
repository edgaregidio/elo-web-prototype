import { skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { PICKER_MAX_PAGE_SIZE } from '../../../constants/pagination'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Ids por requisição de nomes — nunca acima do teto de `limit` das listagens da API. */
export const NAME_LOOKUP_CHUNK = Math.min(50, PICKER_MAX_PAGE_SIZE)

/** Depois de uma falha, a consulta de nomes tenta de novo neste intervalo, até este limite. */
const NAME_RETRY_MS = 30_000
const NAME_RETRY_LIMIT = 4

/** id → nome, ou `null` para "o backend não conhece este id". */
type NameMap = Record<string, string | null>

const NO_NAMES: NameMap = {}

function mergeNames(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  partner: string | undefined,
  entries: NameMap,
) {
  queryClient.setQueryData<NameMap>(queryKeys.syncConfig.nameMap(dimension, partner), (prev) => ({
    ...prev,
    ...entries,
  }))
}

/**
 * Volta a perguntar pelos ids marcados como desconhecidos (o espelho do Elo
 * pode ter alcançado): tira as marcas e refaz as consultas de lote ativas.
 */
export function retryUnknownNames(queryClient: QueryClient) {
  queryClient.setQueriesData<NameMap>(
    { queryKey: [...queryKeys.syncConfig.all, 'name-map'] },
    (prev) => prev && Object.fromEntries(Object.entries(prev).filter(([, name]) => name !== null)),
  )
  void queryClient.invalidateQueries({ queryKey: [...queryKeys.syncConfig.all, 'names'] })
}

/** O operador acabou de escolher o item: o nome já é conhecido, sem consulta. */
export function rememberOptionName(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  item: SyncConfigOption,
  partner?: string,
) {
  mergeNames(queryClient, dimension, partner, { [item.id]: item.name })
}

/**
 * Nomes dos ids que já estão no documento.
 *
 * Uma entrada de cache por dimensão (`syncConfig.nameMap`) guarda id → nome,
 * ou `null` para "o backend não conhece" (ainda não espelhado no Elo). Este
 * hook a OBSERVA sem nunca buscá-la sozinho (`skipToken`): um nome gravado
 * por qualquer parte da tela — outra seção, ou o item recém-escolhido no
 * seletor — aparece aqui na hora.
 *
 * Só os ids AUSENTES do mapa vão à API, numa consulta de lote em pedaços de
 * {@link NAME_LOOKUP_CHUNK}, em paralelo. Como o desconhecido também entra no
 * mapa, nem a chegada dos nomes nem uma edição o perguntam de novo; ele volta
 * a ser perguntado numa visita seguinte, quando o mapa já saiu do cache.
 *
 * Devolve id → nome, ou `null` para o desconhecido; o que ainda não se
 * sabe (carregando, ou a consulta falhou) fica fora do mapa.
 */
export function useOptionNames(
  dimension: SyncConfigOptionDimension,
  ids: readonly string[],
  partner?: string,
): Map<string, string | null> {
  const queryClient = useQueryClient()
  const idsKey = [...new Set(ids)].sort().join(',')
  const unique = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])

  const { data: known = NO_NAMES } = useQuery<NameMap>({
    queryKey: queryKeys.syncConfig.nameMap(dimension, partner),
    queryFn: skipToken,
  })

  const { names, missing } = useMemo(() => {
    // Inclui o `null` (desconhecido): quem exibe distingue "o backend não
    // conhece" de "ainda não se sabe" (ausente do mapa).
    const found = new Map<string, string | null>()
    const absent: string[] = []
    for (const id of unique) {
      const entry = known[id]
      if (entry === undefined) absent.push(id)
      else found.set(id, entry)
    }
    return { names: found, missing: absent }
  }, [unique, known])

  useQuery({
    // A chave é o CONJUNTO de ids, não o que falta: um pedaço que falhe
    // enquanto outros chegam não troca a chave — a nova tentativa segue o
    // ritmo e o limite abaixo, em vez de disparar na hora.
    queryKey: queryKeys.syncConfig.names(dimension, unique, partner),
    queryFn: async () => {
      // O que falta é lido AGORA, não do render: as novas tentativas do
      // TanStack reusam esta função, e os pedaços já gravados não se repetem.
      const known =
        queryClient.getQueryData<NameMap>(queryKeys.syncConfig.nameMap(dimension, partner)) ??
        NO_NAMES
      const todo = unique.filter((id) => !(id in known))
      const chunks: string[][] = []
      for (let start = 0; start < todo.length; start += NAME_LOOKUP_CHUNK) {
        chunks.push(todo.slice(start, start + NAME_LOOKUP_CHUNK))
      }
      // Cada pedaço por si: um que falhe não descarta os nomes dos outros.
      const settled = await Promise.allSettled(
        chunks.map((chunk) =>
          listSyncConfigOptions(dimension, { ids: chunk, partner, limit: chunk.length }),
        ),
      )
      const entries: NameMap = {}
      let failure: unknown = null
      settled.forEach((outcome, index) => {
        if (outcome.status === 'rejected') {
          failure = outcome.reason
          return
        }
        const page = outcome.value
        const chunk = chunks[index]
        const found = new Map(page.items.map((item) => [item.id, item.name]))
        // "Desconhecido" só quando a resposta veio COMPLETA: com itens
        // descartados, ou cortada por um teto de `limit` menor que o pedaço,
        // o id que falta pode simplesmente não ter vindo.
        // E se veio algum id FORA do pedaço, o servidor ignorou o filtro `ids`
        // (devolveu uma página qualquer): nada ali diz quem é desconhecido.
        const requested = new Set(chunk)
        const filtered = page.items.every((item) => requested.has(item.id))
        const complete = page.complete && filtered
        for (const id of chunk) {
          const name = found.get(id)
          if (name !== undefined) entries[id] = name
          else if (complete) entries[id] = null
        }
      })
      mergeNames(queryClient, dimension, partner, entries)
      // Os pedaços que falharam continuam fora do mapa; o erro faz a consulta
      // tentar de novo (ver `refetchInterval`).
      if (failure) throw failure
      return todo.length
    },
    enabled: missing.length > 0,
    // Uma camada só de novas tentativas (a do `refetchInterval` abaixo), e
    // não ela multiplicada pelo `retry` padrão.
    retry: false,
    // Uma falha (rede, API fora) tenta de novo sozinha, sem pressa, até
    // NAME_RETRY_LIMIT falhas deste conjunto de ids — para um erro permanente
    // não virar polling eterno. Depois disso, quem repergunta é o foco na
    // janela, uma nova montagem ou o "Atualizar status" (`retryUnknownNames`).
    refetchInterval: (query) =>
      query.state.status === 'error' && query.state.errorUpdateCount < NAME_RETRY_LIMIT
        ? NAME_RETRY_MS
        : false,
  })

  return names
}
