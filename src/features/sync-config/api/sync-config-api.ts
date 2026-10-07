import { PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { apiRequest } from '../../../lib/api/api-client'
import { UnexpectedSyncConfigResponseError } from '../sync-config-errors'
import { canonicalId, parseDocument, toFilterBody } from '../sync-config-state'
import type { PageResult } from '../../../types/pagination.types'
import {
  SYNC_CONFIG_PUSH_STATUSES,
  type ProcessSyncConfigBody,
  type SyncConfigDraft,
  type SyncConfigOption,
  type SyncConfigOptionDimension,
  type SyncConfigPublished,
  type SyncConfigPush,
  type SyncConfigPushStatus,
  type SyncConfigRemote,
  type SyncConfigStatusResponse,
  type SyncConfigView,
  type SyncFilterDocument,
} from '../types/sync-config.types'

// O contrato está descrito em `../types/sync-config.types.ts`.

function requireDocument(raw: unknown, where: string): SyncFilterDocument {
  const doc = parseDocument(raw)
  if (!doc) throw new UnexpectedSyncConfigResponseError(`${where} sem as quatro dimensões válidas`)
  return doc
}

/** Tem de ser um objeto (nem nulo, nem ausente). */
function requireObject<T>(raw: unknown, where: string): Partial<Record<keyof T, unknown>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new UnexpectedSyncConfigResponseError(`${where} ausente ou fora do formato`)
  }
  return raw as Partial<Record<keyof T, unknown>>
}

/** Ausente ou nulo = nenhum; qualquer outra coisa tem de ser um objeto. */
function optionalObject<T>(raw: unknown, where: string): Partial<Record<keyof T, unknown>> | null {
  if (raw === null || raw === undefined) return null
  return requireObject<T>(raw, where)
}

/**
 * A resposta de `GET`/`PATCH /sync-config` e `POST /process`, conferida na
 * borda: o que é opcional por natureza (`draft`, `published`) pode vir nulo;
 * um filtro que veio, veio inteiro — senão é erro, nunca o vazio (que no
 * gav-tse é TODOS). `push` e `draftDiffersFromPublished` têm de vir: sem
 * eles a tela não saberia dizer se algo foi aplicado.
 */
function normalizeView(raw: unknown): SyncConfigView {
  const view = requireObject<SyncConfigView>(raw, 'corpo')
  if (typeof view.draftDiffersFromPublished !== 'boolean') {
    throw new UnexpectedSyncConfigResponseError('draftDiffersFromPublished ausente')
  }
  return {
    draft: parseDraft(view.draft),
    published: parsePublished(view.published),
    draftDiffersFromPublished: view.draftDiffersFromPublished,
    push: parsePush(view.push),
  }
}

function parseDraft(raw: unknown): SyncConfigDraft | null {
  const draft = optionalObject<SyncConfigDraft>(raw, 'draft')
  if (!draft) return null
  if (!isIsoOrNull(draft.updatedAt ?? null)) {
    throw new UnexpectedSyncConfigResponseError('draft.updatedAt ilegível')
  }
  return {
    // As dimensões vêm ACHATADAS no próprio rascunho.
    ...requireDocument(draft, 'draft'),
    // `draftRevision` do POST tem de ser ≥ 1, e só um rascunho salvo existe.
    revision: requireInteger(draft.revision, 'draft.revision', 1),
    updatedBy: parseUserId(draft.updatedBy),
    updatedAt: (draft.updatedAt ?? null) as string | null,
  }
}

function parsePublished(raw: unknown): SyncConfigPublished | null {
  const published = optionalObject<SyncConfigPublished>(raw, 'published')
  if (!published) return null
  if (!isIsoDate(published.publishedAt)) {
    throw new UnexpectedSyncConfigResponseError('published.publishedAt ausente ou ilegível')
  }
  return {
    // Obrigatória: todas as comparações de versão partem dela.
    version: requireInteger(published.version, 'published.version', 0),
    filter: requireDocument(published.filter, 'published.filter'),
    publishedBy: parseUserId(published.publishedBy),
    publishedAt: published.publishedAt,
    draftRevision: requireInteger(published.draftRevision, 'published.draftRevision', 0),
  }
}

/**
 * Quem salvou/publicou: o UUID do usuário. Cosmético — um formato
 * inesperado vira `null` (o autor some da tela) em vez de "[object Object]"
 * ou de derrubar a tela.
 */
function parseUserId(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

function requireInteger(value: unknown, where: string, min: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) {
    throw new UnexpectedSyncConfigResponseError(`${where} ausente ou não é um inteiro ≥ ${min}`)
  }
  return value
}

function optionalVersion(value: unknown, where: string): number | null {
  if (value === null || value === undefined) return null
  return requireInteger(value, where, 0)
}

/**
 * Carimbo ISO 8601 com data, hora e fuso (`2026-10-04T09:00:00Z`, com ou sem
 * segundos/frações, `Z` ou `±hh:mm`) e uma data que existe. Não basta o
 * `Date.parse` entender: ele aceita `"1"` ou `"2024"`, e um carimbo assim
 * faria um push recém-publicado parecer travado há anos. O fuso SEM os
 * dois-pontos (`+0300`) fica de fora: nem todo navegador o lê.
 */
const ISO_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/
const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  const match = ISO_TIMESTAMP.exec(value)
  if (!match || Number.isNaN(Date.parse(value))) return false
  // O `Date.parse` rola datas que não existem (30/02 vira 02/03): conferir
  // o calendário e o relógio pelos próprios números.
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth && hour <= 23 && minute <= 59
}

const isIsoOrNull = (value: unknown): value is string | null => value === null || isIsoDate(value)

const isTextOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

const isPushStatus = (value: unknown): value is SyncConfigPushStatus =>
  (SYNC_CONFIG_PUSH_STATUSES as readonly unknown[]).includes(value)

/**
 * O push, conferido: o status é um enum FECHADO — um valor novo no backend
 * é formato desconhecido, não "pendente" nem "sucesso" adivinhado.
 */
function parsePush(raw: unknown): SyncConfigPush {
  const push = requireObject<SyncConfigPush>(raw, 'push')
  const requestedAt = push.requestedAt ?? null
  const acceptedAt = push.acceptedAt ?? null
  const error = push.error ?? null
  const backfillJobs = push.backfillJobs ?? []
  if (
    !isPushStatus(push.status) ||
    !isIsoOrNull(requestedAt) ||
    !isIsoOrNull(acceptedAt) ||
    // `error` é TEXTO livre (a recusa do gav-tse, o motivo do não confirmado), não data.
    !isTextOrNull(error) ||
    !Array.isArray(backfillJobs)
  ) {
    throw new UnexpectedSyncConfigResponseError('push fora do formato')
  }
  const version = optionalVersion(push.version, 'push.version')
  // Fora de `NEVER_PUBLISHED`, o status é DE uma versão: sem ela, não há do que falar.
  if (push.status !== 'NEVER_PUBLISHED' && version === null) {
    throw new UnexpectedSyncConfigResponseError('push.version ausente')
  }
  return { status: push.status, version, requestedAt, acceptedAt, error, backfillJobs }
}

const isBoolOrNull = (value: unknown): value is boolean | null =>
  value === null || typeof value === 'boolean'

/**
 * A leitura ao vivo do gav-tse. As versões e os booleanos que a tela
 * compara são conferidos; `source` fora do enum vira `null` (só informativo).
 *
 * `appliedAt`/`receivedAt` são texto: o voucher-api os repassa VERBATIM do
 * gav-tse (`z.string().nullable()`, tolerante de propósito) e a tela só os
 * exibe — nenhuma conta parte deles. Exigir o carimbo estrito aqui faria um
 * fuso sem dois-pontos lá derrubar a leitura inteira, e com ela o aviso de
 * versão divergente. `readAt` é do relógio do banco do Elo: esse é conferido.
 */
function parseRemote(raw: unknown): SyncConfigRemote {
  const remote = requireObject<SyncConfigRemote>(raw, 'remote')
  const reachable = remote.reachable ?? null
  const present = remote.present ?? null
  const matchesPublished = remote.matchesPublished ?? null
  const appliedAt = remote.appliedAt ?? null
  const receivedAt = remote.receivedAt ?? null
  const error = remote.error ?? null
  if (
    !isBoolOrNull(reachable) ||
    typeof remote.refreshing !== 'boolean' ||
    !isBoolOrNull(present) ||
    !isBoolOrNull(matchesPublished) ||
    !isTextOrNull(appliedAt) ||
    !isTextOrNull(receivedAt) ||
    !isTextOrNull(error) ||
    !isIsoDate(remote.readAt)
  ) {
    throw new UnexpectedSyncConfigResponseError('remote fora do formato')
  }
  return {
    reachable,
    refreshing: remote.refreshing,
    present,
    version: optionalVersion(remote.version, 'remote.version'),
    appliedAt,
    receivedAt,
    source: remote.source === 'database' || remote.source === 'secret' ? remote.source : null,
    matchesPublished,
    error,
    readAt: remote.readAt,
  }
}

/** `GET /sync-config` — rascunho, última versão publicada e o status do push (só o banco). */
export async function getSyncConfig(): Promise<SyncConfigView> {
  return normalizeView(await apiRequest<unknown>('/sync-config', { op: 'syncConfig.get' }))
}

/**
 * `GET /sync-config/status` — o push e a leitura AO VIVO do gav-tse: a
 * versão em vigor lá, quando passou a valer e se é a publicada aqui. Responde
 * 200 mesmo com o gav-tse fora do ar (`remote.reachable: false`).
 */
export async function getSyncConfigStatus(): Promise<SyncConfigStatusResponse> {
  const raw = requireObject<SyncConfigStatusResponse>(
    await apiRequest<unknown>('/sync-config/status', { op: 'syncConfig.status' }),
    'corpo de /status',
  )
  return { push: parsePush(raw.push), remote: parseRemote(raw.remote) }
}

/**
 * `PATCH /sync-config` — só salva o rascunho. Não publica nem empurra nada.
 * Manda SEMPRE as quatro dimensões (cada chave substitui a dimensão inteira)
 * e só elas: uma chave a mais seria 400.
 */
export async function saveSyncConfigDraft(document: SyncFilterDocument): Promise<SyncConfigView> {
  return normalizeView(
    await apiRequest<unknown>('/sync-config', {
      op: 'syncConfig.saveDraft',
      method: 'PATCH',
      body: toFilterBody(document),
    }),
  )
}

/**
 * `POST /sync-config/process` — o "Processar configuração". Publica o
 * rascunho SALVO na revisão conferida e enfileira o push ao gav-tse; a
 * resposta (202) chega antes do push, que é assíncrono. As chaves opcionais
 * só vão quando ligadas (o corpo é uma lista fechada de chaves).
 */
export async function processSyncConfig(body: ProcessSyncConfigBody): Promise<SyncConfigView> {
  const payload: ProcessSyncConfigBody = { draftRevision: body.draftRevision }
  if (body.confirmUnfiltered) payload.confirmUnfiltered = true
  if (body.resync) payload.resync = true
  return normalizeView(
    await apiRequest<unknown>('/sync-config/process', {
      op: 'syncConfig.process',
      method: 'POST',
      body: payload,
    }),
  )
}

export interface ListSyncConfigOptionsParams {
  /** Casa o NOME (e a sigla, em tenants) ou o COMEÇO do id do TSE. */
  search?: string
  /** Em `gift-types`: só os tipos deste parceiro (o mapa `giftTypes` é por parceiro). */
  partnerTseId?: string
  limit?: number
  offset?: number
}

/** Uma página de opções, com o que quem resolve nomes por id precisa saber. */
export interface SyncConfigOptionPage extends PageResult<SyncConfigOption> {
  /**
   * A página veio comprovadamente íntegra: nada descartado, e o servidor
   * ecoou um `limit` que cobre o pedido.
   */
  intact: boolean
  /**
   * Há mais a pedir (`offset`): o `total` informado vai além do fim desta
   * página — ou, sem `total`, a página veio cheia.
   */
  hasMore: boolean
  /**
   * A resposta veio comprovadamente INTEIRA até o fim do resultado: íntegra
   * e nada além desta página. Sem isso, um id que falta pode só não ter vindo.
   */
  complete: boolean
}

const optionalText = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/**
 * `GET /sync-config/options/{dimension}` — o seletor por nome. Lista só o
 * que o Elo ESPELHA do TSE (o que o filtro em vigor já admite), paginado,
 * com `search` e, em `gift-types`, `partnerTseId`. Não há filtro por lista
 * de ids: quem resolve nomes busca cada id (ver `useOptionNames`).
 */
export async function listSyncConfigOptions(
  dimension: SyncConfigOptionDimension,
  params: ListSyncConfigOptionsParams = {},
): Promise<SyncConfigOptionPage> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.partnerTseId) searchParams.set('partnerTseId', params.partnerTseId)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<unknown>(
    `/sync-config/options/${dimension}${queryStr ? `?${queryStr}` : ''}`,
    { op: 'syncConfig.options' },
  )
  // Corpo sem `items` (HTML de fallback, 204, outra forma) é formato
  // desconhecido, não "nenhuma opção": viraria "nome indisponível" para tudo.
  const raw = response as {
    items?: unknown
    limit?: unknown
    total?: unknown
    offset?: unknown
  } | null
  if (typeof raw !== 'object' || raw === null || !Array.isArray(raw.items)) {
    throw new UnexpectedSyncConfigResponseError(`opções de ${dimension} sem lista de itens`)
  }
  // Cada item conferido: `tseId` canônico em string (como os do filtro — um
  // id numérico não casaria com `includes('153')` nem com o cache de nomes),
  // nome em texto. Item que não confere fica de fora (`String(undefined)`
  // poria o id "undefined" no filtro) e sai do `total`; os demais seguem
  // utilizáveis. Uma página em que NENHUM item serve é forma desconhecida.
  const items: SyncConfigOption[] = []
  for (const entry of raw.items as unknown[]) {
    // Item que nem objeto é (`null`, número) também só fica de fora.
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as Record<string, unknown>
    const tseId = canonicalId(item.tseId)
    if (tseId === null || typeof item.name !== 'string') continue
    const option: SyncConfigOption = { tseId, name: item.name, orphaned: item.orphaned === true }
    // Os campos próprios de cada lista, só onde existem (texto ou nulo).
    if (dimension === 'tenants') option.acronym = optionalText(item.acronym)
    if (dimension === 'units') {
      option.tenantTseId = canonicalId(item.tenantTseId)
      option.tenantName = optionalText(item.tenantName)
    }
    if (dimension === 'gift-types') {
      option.partnerTseId = canonicalId(item.partnerTseId)
      option.partnerName = optionalText(item.partnerName)
    }
    items.push(option)
  }
  const rawCount = (raw.items as unknown[]).length
  if (rawCount > 0 && items.length === 0) {
    throw new UnexpectedSyncConfigResponseError(`opções de ${dimension} sem tseId canônico ou nome`)
  }
  const dropped = rawCount - items.length
  const echoedLimit = typeof raw.limit === 'number' ? raw.limit : null
  const echoedTotal = typeof raw.total === 'number' ? raw.total : null
  const offset = typeof raw.offset === 'number' ? raw.offset : (params.offset ?? 0)
  const intact = dropped === 0 && echoedLimit !== null && echoedLimit >= (params.limit ?? 0)
  // Sem `total`, uma página CHEIA (tantos itens quanto o `limit` ecoado) pode
  // ter continuação: só uma página incompleta prova o fim.
  const hasMore =
    echoedTotal !== null
      ? echoedTotal > offset + rawCount
      : echoedLimit !== null && rawCount > 0 && rawCount >= echoedLimit
  return {
    items,
    total: Math.max((echoedTotal ?? rawCount) - dropped, items.length),
    limit: echoedLimit ?? params.limit ?? PICKER_PAGE_SIZE,
    offset,
    intact,
    hasMore,
    complete: intact && !hasMore,
  }
}
