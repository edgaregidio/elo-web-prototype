import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'

export interface AuditEntry {
  id: string
  entity: string
  entityId: string
  action: string
  actorUserId: string | null
  payload: Record<string, unknown>
  occurredAt: string
}

export interface ListAuditParams {
  /**
   * Opcional pra permitir a Trilha de `/auditoria` (PP-108) sem recorte de
   * objeto — `entity`/`entityId` continuam obrigatórios pra quem busca o
   * histórico de UM objeto (`AuditTimeline`).
   */
  /** Uma entidade ou várias: `entity` é filtro `multi` na API (repetido). */
  entity?: string | readonly string[]
  entityId?: string
  /**
   * Só estas ações. Filtro `multi` do `defineListSpec` do voucher-api: vai
   * como parâmetro REPETIDO (`action=a&action=b`), mapeado para `$in`.
   */
  actions?: readonly string[]
  /** `YYYY-MM-DDTHH:mm:ss.sssZ` (ou `YYYY-MM-DD`) — intervalo em `occurredAt`. */
  occurredFrom?: string
  occurredTo?: string
  /** `occurredAt` ou `-occurredAt` (padrão da API). */
  sort?: string
  limit?: number
  offset?: number
}

/** `GET /audit` — exige `canViewAudit`. Mais recente primeiro. */
export function listAudit(params: ListAuditParams): Promise<PageResult<AuditEntry>> {
  const search = new URLSearchParams()
  const entities = typeof params.entity === 'string' ? [params.entity] : (params.entity ?? [])
  for (const entity of entities) search.append('entity', entity)
  if (params.entityId) search.set('entityId', params.entityId)
  for (const action of params.actions ?? []) search.append('action', action)
  if (params.occurredFrom) search.set('occurredFrom', params.occurredFrom)
  if (params.occurredTo) search.set('occurredTo', params.occurredTo)
  if (params.sort) search.set('sort', params.sort)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))
  return apiRequest<PageResult<AuditEntry>>(`/audit?${search.toString()}`, { op: 'audit.list' })
}
