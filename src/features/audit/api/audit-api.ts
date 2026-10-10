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
  entity: string
  entityId: string
  /**
   * Só estas ações. Filtro `multi` do `defineListSpec` do voucher-api: vai
   * como parâmetro REPETIDO (`action=a&action=b`), mapeado para `$in`.
   */
  actions?: readonly string[]
  limit?: number
  offset?: number
}

/** `GET /audit` — exige `canViewAudit`. Mais recente primeiro. */
export function listAudit(params: ListAuditParams): Promise<PageResult<AuditEntry>> {
  const search = new URLSearchParams({ entity: params.entity, entityId: params.entityId })
  for (const action of params.actions ?? []) search.append('action', action)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))
  return apiRequest<PageResult<AuditEntry>>(`/audit?${search.toString()}`)
}
