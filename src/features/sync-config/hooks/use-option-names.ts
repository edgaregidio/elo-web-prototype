import { skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { queryKeys } from '../../../lib/query/query-keys'
import { listSyncConfigOptions, type SyncConfigOptionPage } from '../api/sync-config-api'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/**
 * `limit` de cada busca de nome: o teto das listagens de opções do voucher-api
 * (`SYNC_CONFIG_*_OPTION_LIST_SPEC`). A busca por um id também traz os ids que
 * COMEÇAM com ele e os nomes que o contêm; quanto maior a página, mais chance
 * de ela vir inteira e o "não conhece" poder ser afirmado.
 */
export const NAME_LOOKUP_LIMIT = 200

/**
 * Depois de uma resposta inconclusiva (falha, ou incompleta), o id é
 * perguntado de novo neste intervalo; esgotado o limite, para de perguntar
 * até o "Atualizar status" — e continua SEM nome ("ID x"), nunca `null`:
 * `null` é o backend ter dito que não conhece, e uma queda não diz isso.
 */
const NAME_RETRY_MS = 30_000
export const NAME_RETRY_LIMIT = 4

/** Quantas buscas de nome rodam ao mesmo tempo, por dimensão. */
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

/**
 * Todos os itens casam com a busca pelo id — o começo do `tseId`, ou o id
 * dentro do nome (ou da sigla, em tenants), como a `search` da API casa. Um
 * item que não casa mostra que o servidor ignorou a busca (página qualquer):
 * a ausência do id não diz nada.
 */
function honorsSearch(page: Pick<SyncConfigOptionPage, 'items'>, id: string): boolean {
  return page.items.every(
    (item) =>
      item.tseId.startsWith(id) || item.name.includes(id) || (item.acronym ?? '').includes(id),
  )
}

/**
 * Quantas páginas de `NAME_LOOKUP_LIMIT` a busca de UM id percorre. A busca
 * por um id curto (`5`) traz também todo id que começa com ele e todo nome
 * que o contém, ordenados por NOME — o próprio id pode estar além da
 * primeira página. Esgotado o teto sem achá-lo, a tentativa é inconclusiva.
 */
export const NAME_LOOKUP_MAX_PAGES = 5

/** Nome achado, `null` (o backend não conhece), ou `undefined` (inconclusivo). */
type LookupOutcome = string | null | undefined

/**
 * O nome de UM id: busca por ele e casa EXATAMENTE o `tseId`, página a
 * página enquanto o servidor disser que há mais. "Desconhecido" só quando o
 * resultado inteiro veio, íntegro e só com o que casa com a busca.
 */
async function lookupName(
  dimension: SyncConfigOptionDimension,
  id: string,
  partner: string | undefined,
): Promise<LookupOutcome> {
  let allIntact = true
  let offset = 0
  for (let page = 0; page < NAME_LOOKUP_MAX_PAGES; page++) {
    const result = await listSyncConfigOptions(dimension, {
      search: id,
      partnerTseId: partner,
      limit: NAME_LOOKUP_LIMIT,
      offset,
    })
    // A próxima página começa onde ESTA terminou pelo `limit` que o servidor
    // ecoou: um teto menor que o pedido pularia os itens entre os dois.
    offset = result.offset + result.limit
    const match = result.items.find((item) => item.tseId === id)
    if (match) return match.name
    // O servidor ignorou a busca (página qualquer): a ausência não diz nada.
    if (!honorsSearch(result, id)) return undefined
    allIntact &&= result.intact
    if (!result.hasMore) return result.complete && allIntact ? null : undefined
  }
  return undefined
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
 * pode ter alcançado): tira as marcas e refaz as consultas de nomes ativas.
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
  mergeNames(queryClient, dimension, partner, { [item.tseId]: item.name })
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
 * Só os ids AUSENTES do mapa vão à API. As rotas de opções não filtram por
 * lista de ids; a `search` delas casa o COMEÇO do id do TSE, então cada id é
 * buscado por si e casado EXATAMENTE (`tseId`) na resposta — poucas buscas
 * por vez. "Desconhecido" só quando a resposta veio inteira e só com o que
 * casa com a busca; senão a tentativa é inconclusiva e o id segue sem nome
 * ("ID 123"). Uma resposta inconclusiva conta uma tentativa por id,
 * espaçadas; esgotado o limite, o id para de ser pedido. Como o desconhecido
 * também entra no mapa, nem a chegada dos nomes nem uma edição o perguntam
 * de novo; volta a ser perguntado pelo "Atualizar status" ou numa visita
 * seguinte, quando o mapa já saiu do cache.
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
      // Uma busca POR ID (a API não filtra por lista de ids), poucas de cada
      // vez: um documento grande não dispara dezenas de pedidos juntos, e uma
      // que falhe não descarta as outras.
      const settled = await settleWithLimit(todo, NAME_LOOKUP_CONCURRENCY, (id) =>
        lookupName(dimension, id, partner),
      )
      const entries: NameMap = {}
      // Só os ids DESTE pedido: ausente aqui = resolvido (sai das tentativas).
      const nextAttempts: Attempts = {}
      let failure: unknown = null
      settled.forEach((outcome, index) => {
        const id = todo[index]
        if (outcome.status === 'rejected') {
          failure = outcome.reason
          recordInconclusive(id, attempts, now, nextAttempts)
          return
        }
        if (outcome.value !== undefined) {
          // O nome, ou `null`: a busca veio INTEIRA e só com o que casa com o
          // id, e ele não está — o espelho do Elo não o conhece.
          entries[id] = outcome.value
        } else {
          // Não veio, e não dá para dizer que é desconhecido (resultado
          // cortado, itens descartados, ou o servidor ignorou a busca): conta
          // como tentativa, para não repetir a cada edição.
          recordInconclusive(id, attempts, now, nextAttempts)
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
