import { PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { apiRequest } from '../../../lib/api/api-client'
import { normalizePage } from '../../../lib/api/normalize-page'
import type { PageResult } from '../../../types/pagination.types'
import type {
  SyncConfigOption,
  SyncConfigOptionDimension,
  SyncConfigView,
  SyncFilterDocument,
} from '../types/sync-config.types'

// Contrato ASSUMIDO a partir do texto do PP-234 — ver `../types/sync-config.types.ts`.

function toIds(value: unknown): string[] {
  // `String` também absorve ids numéricos, a grafia de SAÍDA do schema do gav-tse.
  return Array.isArray(value) ? value.map(String) : []
}

function toDocument(raw: unknown): SyncFilterDocument {
  const doc = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const giftTypes: Record<string, string[]> = {}
  if (typeof doc.giftTypes === 'object' && doc.giftTypes !== null) {
    for (const [partner, types] of Object.entries(doc.giftTypes)) giftTypes[partner] = toIds(types)
  }
  return {
    tenants: toIds(doc.tenants),
    units: toIds(doc.units),
    partners: toIds(doc.partners),
    giftTypes,
  }
}

/**
 * A resposta, completa. Como o contrato é suposto, um campo ausente ou nulo
 * (`giftTypes: null`, `draft` faltando) vira o vazio correspondente aqui, na
 * borda, em vez de derrubar a tela no render.
 */
function normalizeView(raw: SyncConfigView | undefined): SyncConfigView {
  return {
    draft: raw?.draft ? { ...raw.draft, document: toDocument(raw.draft.document) } : null,
    published: raw?.published
      ? { ...raw.published, document: toDocument(raw.published.document) }
      : null,
    lastPush: raw?.lastPush ?? null,
    appliedVersion: raw?.appliedVersion ?? null,
  }
}

/** `GET /sync-config` — rascunho, última versão publicada e o status do último push. */
export async function getSyncConfig(): Promise<SyncConfigView> {
  return normalizeView(await apiRequest<SyncConfigView | undefined>('/sync-config'))
}

/** `PATCH /sync-config` — só salva o rascunho. Não publica nem empurra nada. */
export async function saveSyncConfigDraft(document: SyncFilterDocument): Promise<SyncConfigView> {
  return normalizeView(
    await apiRequest<SyncConfigView | undefined>('/sync-config', {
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
  return normalizeView(
    await apiRequest<SyncConfigView | undefined>('/sync-config/process', { method: 'POST' }),
  )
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
): Promise<PageResult<SyncConfigOption>> {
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
  const page = normalizePage(response, params, PICKER_PAGE_SIZE)
  // Ids sempre string, como os do documento: um id numérico na resposta não
  // casaria com `includes('153')` nem com a chave do cache de nomes.
  return { ...page, items: page.items.map((item) => ({ ...item, id: String(item.id) })) }
}
