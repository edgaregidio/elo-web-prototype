import { skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { WIDE_PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Ids por requisição de nomes — nunca acima do teto de `limit` das listagens da API. */
export const NAME_LOOKUP_CHUNK = WIDE_PICKER_PAGE_SIZE

/**
 * Depois de uma resposta inconclusiva (falha, ou incompleta), o id é
 * perguntado de novo neste intervalo; esgotado o limite, para de perguntar
 * até o "Atualizar status" — e continua SEM nome ("ID x"), nunca `null`:
 * `null` é o backend ter dito que não conhece, e uma queda não diz isso.
 */
const NAME_RETRY_MS = 30_000
export const NAME_RETRY_LIMIT = 4

/** Quantos pedidos de lote rodam ao mesmo tempo, por dimensão. */
const NAME_LOOKUP_CONCURRENCY = 3

/** id → nome, ou `null` para "o backend não conhece este id". */
type NameMap = Record<string, string | null>

/**
 * id → tentativas sem resposta conclusiva (falha, ou resposta incompleta).
 * `pending`: reservado por uma consulta ainda em voo (ver a reserva abaixo).
 */
type Attempts = Record<string, { count: number; at: number; pending?: boolean }>

const NO_NAMES: NameMap = {}

function readNames(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  partner: string | undefined,
): NameMap {
  return queryClient.getQueryData<NameMap>(queryKeys.syncConfig.nameMap(dimension, partner)) ?? {}
}

function readAttempts(
  queryClient: QueryClient,
  dimension: SyncConfigOptionDimension,
  partner: string | undefined,
): Attempts {
  return (
    queryClient.getQueryData<Attempts>(queryKeys.syncConfig.nameAttempts(dimension, partner)) ?? {}
  )
}

/**
 * Folga do intervalo: a reserva é carimbada um instante DEPOIS de o
 * `refetchInterval` (mesmo período) disparar, então o disparo seguinte chega
 * milissegundos antes de o id "vencer" — sem folga, perderia a vez a cada dois.
 */
const NAME_RETRY_SLACK_MS = 2_000

/**
 * Uma reserva (`pending`) mais velha que isto é de uma consulta abandonada: o
 * id volta a poder ser pedido. Folgado de propósito — vários pedaços em fila,
 * cada um até o timeout da API, podem levar bem mais que um intervalo.
 */
const NAME_PENDING_STALE_MS = 2 * 60_000

function dueForAttempt(attempt: Attempts[string] | undefined, now: number): boolean {
  if (!attempt) return true
  const age = now - attempt.at
  // Ainda em voo: não pedir de novo (o pedido em curso responde por ele).
  if (attempt.pending && age < NAME_PENDING_STALE_MS) return false
  return attempt.count < NAME_RETRY_LIMIT && age >= NAME_RETRY_MS - NAME_RETRY_SLACK_MS
}

/**
 * Conta mais uma tentativa inconclusiva do id. Atingido o limite, a contagem
 * fica lá e `dueForAttempt` deixa de escolhê-lo: o id para de ser pedido, sem
 * virar "desconhecido".
 */
function recordInconclusive(id: string, attempts: Attempts, now: number, nextAttempts: Attempts) {
  nextAttempts[id] = { count: (attempts[id]?.count ?? 0) + 1, at: now }
}

/** `Promise.allSettled`, mas com no máximo `limit` tarefas ao mesmo tempo. */
async function settleWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      try {
        results[index] = { status: 'fulfilled', value: await task(items[index]) }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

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
  // As tentativas também recomeçam: "Atualizar" é pedir de novo. Zeradas no
  // lugar (não removidas: a entrada é observada pela tela), menos as reservas
  // das consultas ainda em voo — senão o mesmo pedaço seria pedido de novo.
  queryClient.setQueriesData<Attempts>(
    { queryKey: [...queryKeys.syncConfig.all, 'name-attempts'] },
    (prev) =>
      prev && Object.fromEntries(Object.entries(prev).filter(([, attempt]) => attempt.pending)),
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
 * {@link NAME_LOOKUP_CHUNK}, poucos por vez. Uma resposta inconclusiva conta
 * uma tentativa por id, espaçadas; esgotado o limite, o id para de ser pedido.
 * Como o desconhecido também entra no mapa, nem a chegada dos nomes nem uma
 * edição o perguntam de novo; volta a ser perguntado pelo "Atualizar status"
 * ou numa visita seguinte, quando o mapa já saiu do cache.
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
  // As tentativas por id também ficam numa entrada observada: sem observador,
  // o cache a descartaria depois do `gcTime` com a tela aberta, e o limite de
  // tentativas recomeçaria sozinho. Nenhum campo lido = nenhum re-render.
  useQuery<Attempts>({
    queryKey: queryKeys.syncConfig.nameAttempts(dimension, partner),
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
    // A chave é o CONJUNTO de ids: uma edição troca a chave, mas o ritmo e o
    // limite de novas tentativas são POR ID (`nameAttempts`), compartilhados
    // por todas as consultas — trocar a chave não os zera.
    queryKey: queryKeys.syncConfig.names(dimension, unique, partner),
    queryFn: async () => {
      // O que perguntar é decidido AGORA (não no render): o que ainda falta
      // e cuja última tentativa já respirou o intervalo, dentro do limite.
      const now = Date.now()
      const known = readNames(queryClient, dimension, partner)
      const attempts = readAttempts(queryClient, dimension, partner)
      const todo = unique.filter((id) => !(id in known) && dueForAttempt(attempts[id], now))
      const attemptsKey = queryKeys.syncConfig.nameAttempts(dimension, partner)
      // Reserva: os ids deste pedido ficam "em andamento" (tentativa carimbada
      // agora, contagem igual). Uma edição no meio troca a chave e começa outra
      // consulta, que não os pede de novo enquanto esta não termina.
      if (todo.length > 0) {
        queryClient.setQueryData<Attempts>(attemptsKey, (prev) => {
          const next = { ...prev }
          for (const id of todo) {
            next[id] = { count: prev?.[id]?.count ?? 0, at: now, pending: true }
          }
          return next
        })
      }
      const chunks: string[][] = []
      for (let start = 0; start < todo.length; start += NAME_LOOKUP_CHUNK) {
        chunks.push(todo.slice(start, start + NAME_LOOKUP_CHUNK))
      }
      // Cada pedaço por si (um que falhe não descarta os outros), poucos de
      // cada vez: um documento grande não dispara dezenas de pedidos juntos.
      const settled = await settleWithLimit(chunks, NAME_LOOKUP_CONCURRENCY, (chunk) =>
        listSyncConfigOptions(dimension, { ids: chunk, partner, limit: chunk.length }),
      )
      const entries: NameMap = {}
      // Só os ids DESTE pedido: ausente aqui = resolvido (sai das tentativas).
      const nextAttempts: Attempts = {}
      let failure: unknown = null
      settled.forEach((outcome, index) => {
        const chunk = chunks[index]
        if (outcome.status === 'rejected') {
          failure = outcome.reason
          for (const id of chunk) recordInconclusive(id, attempts, now, nextAttempts)
          return
        }
        const page = outcome.value
        const found = new Map(page.items.map((item) => [item.id, item.name]))
        // "Desconhecido" só quando a resposta veio COMPLETA: com itens
        // descartados, ou cortada por um teto de `limit` menor que o pedaço,
        // o id que falta pode simplesmente não ter vindo. E se veio algum id
        // FORA do pedaço, o servidor ignorou o filtro `ids` (página qualquer).
        const requested = new Set(chunk)
        const filtered = page.items.every((item) => requested.has(item.id))
        const complete = page.complete && filtered
        for (const id of chunk) {
          const name = found.get(id)
          if (name !== undefined) {
            entries[id] = name
          } else if (complete) {
            entries[id] = null
          } else {
            // Não veio, e não dá para dizer que é desconhecido: conta como
            // tentativa, para não repetir a cada edição.
            recordInconclusive(id, attempts, now, nextAttempts)
          }
        }
      })
      mergeNames(queryClient, dimension, partner, entries)
      // Mescla SÓ os ids deste pedido: outra consulta em voo (outra chave)
      // grava os seus, e um retrato tirado no início apagaria as contagens dela.
      if (todo.length > 0) {
        queryClient.setQueryData<Attempts>(attemptsKey, (prev) => {
          const next = { ...prev }
          for (const id of todo) {
            if (id in nextAttempts) next[id] = nextAttempts[id]
            else delete next[id]
          }
          return next
        })
      }
      if (failure) throw failure
      return todo.length
    },
    enabled: missing.length > 0,
    // Uma camada só de novas tentativas (o ritmo por id, abaixo), e não ela
    // multiplicada pelo `retry` padrão.
    retry: false,
    // Volta enquanto houver id faltando ainda dentro do limite de tentativas;
    // esgotado o limite, quem repergunta é o "Atualizar status"
    // (`retryUnknownNames`), que tira as marcas e zera as tentativas.
    refetchInterval: () => {
      const attempts = readAttempts(queryClient, dimension, partner)
      return missing.some((id) => (attempts[id]?.count ?? 0) < NAME_RETRY_LIMIT)
        ? NAME_RETRY_MS
        : false
    },
  })

  return names
}
