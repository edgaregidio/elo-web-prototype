import { PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { apiRequest } from '../../../lib/api/api-client'
import { UnexpectedSyncConfigResponseError } from '../sync-config-errors'
import { canonicalId, parseDocument } from '../sync-config-state'
import type { PageResult } from '../../../types/pagination.types'
import type {
  SyncConfigOption,
  SyncConfigOptionDimension,
  SyncConfigActor,
  SyncConfigDraft,
  SyncConfigPublished,
  SyncConfigPush,
  SyncConfigView,
  SyncFilterDocument,
} from '../types/sync-config.types'

// Contrato ASSUMIDO a partir do texto do PP-234 — ver `../types/sync-config.types.ts`.

function requireDocument(raw: unknown, where: string): SyncFilterDocument {
  const doc = parseDocument(raw)
  if (!doc) throw new UnexpectedSyncConfigResponseError(`${where} sem documento válido`)
  return doc
}

/**
 * A resposta, conferida na borda. O contrato é suposto (PP-234 ainda não
 * mesclado): o que é opcional por natureza (`draft`, `published`,
 * `lastPush`, `appliedVersion`) pode vir nulo; um documento que veio, veio
 * inteiro — senão é erro, nunca o vazio. `appliedVersion` tem de vir (nem que
 * nulo): ausente, a tela não veria o gav-tse numa versão diferente e
 * mostraria "aceita" em verde.
 */
function normalizeView(raw: unknown): SyncConfigView {
  if (typeof raw !== 'object' || raw === null) {
    throw new UnexpectedSyncConfigResponseError('corpo ausente')
  }
  if (!('appliedVersion' in raw)) {
    throw new UnexpectedSyncConfigResponseError('appliedVersion ausente')
  }
  const view = raw as Partial<Record<keyof SyncConfigView, unknown>>
  return {
    draft: parseDraft(view.draft),
    published: parsePublished(view.published),
    lastPush: parsePush(view.lastPush),
    appliedVersion: parseVersion(view.appliedVersion ?? null, 'appliedVersion'),
  }
}

/** Ausente ou nulo = nenhum; qualquer outra coisa tem de ser um objeto. */
function optionalObject<T>(raw: unknown, where: string): Partial<Record<keyof T, unknown>> | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'object')
    throw new UnexpectedSyncConfigResponseError(`${where} fora do formato`)
  return raw as Partial<Record<keyof T, unknown>>
}

function parseDraft(raw: unknown): SyncConfigDraft | null {
  const draft = optionalObject<SyncConfigDraft>(raw, 'draft')
  if (!draft) return null
  if (!isIsoDate(draft.updatedAt)) {
    throw new UnexpectedSyncConfigResponseError('draft.updatedAt ausente ou ilegível')
  }
  return {
    document: requireDocument(draft.document, 'draft'),
    updatedAt: draft.updatedAt,
    updatedBy: parseActor(draft.updatedBy),
  }
}

function parsePublished(raw: unknown): SyncConfigPublished | null {
  const published = optionalObject<SyncConfigPublished>(raw, 'published')
  if (!published) return null
  if (!isIsoDate(published.publishedAt)) {
    throw new UnexpectedSyncConfigResponseError('published.publishedAt ausente ou ilegível')
  }
  return {
    publishedAt: published.publishedAt,
    publishedBy: parseActor(published.publishedBy),
    // Obrigatória: todas as comparações de versão partem dela.
    version: requireVersion(published.version, 'published.version'),
    document: requireDocument(published.document, 'published'),
  }
}

/**
 * Quem salvou/publicou. Cosmético: um formato inesperado vira `null` (o
 * nome some da tela) em vez de "[object Object]" ou de um erro de render.
 */
function parseActor(raw: unknown): SyncConfigActor | null {
  if (typeof raw !== 'object' || raw === null) return null
  const actor = raw as { id?: unknown; name?: unknown }
  const id = typeof actor.id === 'string' || typeof actor.id === 'number' ? String(actor.id) : null
  if (id === null) return null
  return { id, name: typeof actor.name === 'string' ? actor.name : null }
}

function requireVersion(value: unknown, where: string): number {
  const version = parseVersion(value ?? null, where)
  if (version === null) throw new UnexpectedSyncConfigResponseError(`${where} ausente`)
  return version
}

function parseVersion(value: unknown, where: string): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new UnexpectedSyncConfigResponseError(`${where} não é um número de versão`)
  }
  return value
}

/**
 * Carimbo ISO 8601 com data, hora e fuso (`2026-10-04T09:00:00Z`, com ou sem
 * segundos/frações, `Z` ou `±hh:mm`) e uma data que existe. Não basta o
 * `Date.parse` entender: ele aceita `"1"` ou `"2024"`, e um carimbo assim
 * faria um push recém-enfileirado parecer travado há anos. O fuso SEM os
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

/** O último push, conferido: as comparações de versão não podem receber `null` nem texto. */
function parsePush(raw: unknown): SyncConfigPush | null {
  const push = optionalObject<SyncConfigPush>(raw, 'lastPush')
  if (!push) return null
  const version = parseVersion(push.version ?? null, 'lastPush.version')
  if (
    version === null ||
    !isIsoDate(push.requestedAt) ||
    !isIsoOrNull(push.acceptedAt ?? null) ||
    // `error` é TEXTO livre (a recusa do gav-tse, `UNCONFIRMED:…`), não data.
    !(push.error === undefined || push.error === null || typeof push.error === 'string')
  ) {
    throw new UnexpectedSyncConfigResponseError('lastPush fora do formato')
  }
  return {
    version,
    requestedAt: push.requestedAt,
    acceptedAt: (push.acceptedAt ?? null) as string | null,
    error: (push.error ?? null) as string | null,
  }
}

/** `GET /sync-config` — rascunho, última versão publicada e o status do último push. */
export async function getSyncConfig(): Promise<SyncConfigView> {
  return normalizeView(await apiRequest<unknown>('/sync-config'))
}

/** `PATCH /sync-config` — só salva o rascunho. Não publica nem empurra nada. */
export async function saveSyncConfigDraft(document: SyncFilterDocument): Promise<SyncConfigView> {
  return normalizeView(
    await apiRequest<unknown>('/sync-config', {
      method: 'PATCH',
      body: document,
    }),
  )
}

/**
 * `POST /sync-config/process` — o "Processar configuração". Publica o
 * rascunho SALVO (não o que está na tela) e enfileira o push ao gav-tse; a
 * resposta chega antes do push, que é assíncrono.
 */
export async function processSyncConfig(): Promise<SyncConfigView> {
  return normalizeView(await apiRequest<unknown>('/sync-config/process', { method: 'POST' }))
}

export interface ListSyncConfigOptionsParams {
  search?: string
  /** Resolve os nomes destes ids (os já presentes no documento). */
  ids?: string[]
  /** Obrigatório em `gift-types`: os tipos são POR parceiro. */
  partner?: string
  limit?: number
  offset?: number
}

/** Uma página de opções, com o que quem resolve nomes por id precisa saber. */
export interface SyncConfigOptionPage extends PageResult<SyncConfigOption> {
  /**
   * A resposta veio comprovadamente INTEIRA para o pedido: nada descartado,
   * o servidor ecoou um `limit` que cobre o pedido e, se informou `total`,
   * mandou todos. Sem isso, um id que falta pode só não ter vindo.
   */
  complete: boolean
}

/**
 * `GET /sync-config/options/{dimension}` — o seletor por nome.
 *
 * SUPOSIÇÃO (o PP-234 só diz "endpoint(s) auxiliares"): uma rota por
 * dimensão, paginada como o resto da API, com `search` para a digitação e
 * `ids` para resolver os nomes do que já está no documento. Um id que o
 * backend não conhece (ainda não espelhado no Elo) simplesmente não volta
 * — a tela mostra o id cru nesse caso, em vez de escondê-lo.
 */
export async function listSyncConfigOptions(
  dimension: SyncConfigOptionDimension,
  params: ListSyncConfigOptionsParams = {},
): Promise<SyncConfigOptionPage> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.ids && params.ids.length > 0) searchParams.set('ids', params.ids.join(','))
  if (params.partner) searchParams.set('partner', params.partner)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<SyncConfigOption> | undefined>(
    `/sync-config/options/${dimension}${queryStr ? `?${queryStr}` : ''}`,
  )
  // Corpo sem `items` (HTML de fallback, 204, outra forma) é formato
  // desconhecido, não "nenhuma opção": viraria "nome indisponível" para tudo.
  if (typeof response !== 'object' || response === null || !Array.isArray(response.items)) {
    throw new UnexpectedSyncConfigResponseError(`opções de ${dimension} sem lista de itens`)
  }
  // A resposta é suposta: os itens são lidos como dados desconhecidos, e a
  // página é montada daqui — `limit`/`total` só valem se o servidor os mandou.
  const raw = response as unknown as {
    items: unknown[]
    limit?: unknown
    total?: unknown
    offset?: unknown
  }
  // Cada item conferido: id canônico em string (como os do documento — um id
  // numérico não casaria com `includes('153')` nem com o cache de nomes),
  // nome em texto, descrição em texto ou ausente. Item que não confere fica
  // de fora (`String(undefined)` poria o id "undefined" no filtro) e sai do
  // `total`; os demais seguem utilizáveis. Uma página em que NENHUM item
  // serve é forma desconhecida, e aí é erro.
  const items: SyncConfigOption[] = []
  for (const entry of raw.items) {
    // Item que nem objeto é (`null`, número) também só fica de fora.
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as Record<string, unknown>
    const id = canonicalId(item.id)
    if (id === null || typeof item.name !== 'string') continue
    const description = typeof item.description === 'string' ? item.description : null
    items.push({ id, name: item.name, description })
  }
  if (raw.items.length > 0 && items.length === 0) {
    throw new UnexpectedSyncConfigResponseError(`opções de ${dimension} sem id canônico ou nome`)
  }
  const dropped = raw.items.length - items.length
  const echoedLimit = typeof raw.limit === 'number' ? raw.limit : null
  const echoedTotal = typeof raw.total === 'number' ? raw.total : null
  const complete =
    dropped === 0 &&
    echoedLimit !== null &&
    echoedLimit >= (params.limit ?? 0) &&
    (echoedTotal === null || echoedTotal <= raw.items.length)
  return {
    items,
    total: Math.max((echoedTotal ?? raw.items.length) - dropped, items.length),
    limit: echoedLimit ?? params.limit ?? PICKER_PAGE_SIZE,
    offset: typeof raw.offset === 'number' ? raw.offset : (params.offset ?? 0),
    complete,
  }
}
