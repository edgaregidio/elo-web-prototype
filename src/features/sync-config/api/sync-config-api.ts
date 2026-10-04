import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type {
  SyncConfigOption,
  SyncConfigOptionDimension,
  SyncConfigView,
  SyncFilterDocument,
} from '../types/sync-config.types'

// Contrato ASSUMIDO a partir do texto do PP-234 — ver `../types/sync-config.types.ts`.

/** `GET /sync-config` — rascunho, última versão publicada e o status do último push. */
export function getSyncConfig(): Promise<SyncConfigView> {
  return apiRequest<SyncConfigView>('/sync-config')
}

/** `PATCH /sync-config` — só salva o rascunho. Não publica nem empurra nada. */
export function saveSyncConfigDraft(document: SyncFilterDocument): Promise<SyncConfigView> {
  return apiRequest<SyncConfigView>('/sync-config', { method: 'PATCH', body: document })
}

/**
 * `POST /sync-config/process` — o "Processar configuração". Publica o
 * rascunho SALVO (não o que está na tela) e enfileira o push ao gav-tse; a
 * resposta chega antes do push, que é assíncrono.
 */
export function processSyncConfig(): Promise<SyncConfigView> {
  return apiRequest<SyncConfigView>('/sync-config/process', { method: 'POST' })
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
  return {
    items: response?.items ?? [],
    total: response?.total ?? 0,
    limit: response?.limit ?? params.limit ?? 0,
    offset: response?.offset ?? params.offset ?? 0,
  }
}
