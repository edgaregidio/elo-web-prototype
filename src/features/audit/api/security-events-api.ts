import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'

/** Os valores de `SecurityEventType` (libs/contracts/src/voucher/enums.ts). */
export type SecurityEventType =
  | 'DUPLICATE_USE_ATTEMPT'
  | 'REPLAY_CONFLICT'
  | 'ATTEMPT_ON_EXPIRED'
  | 'ATTEMPT_ON_BLOCKED'
  | 'ATTEMPT_ON_CANCELLED'
  | 'SIGNATURE_FAILURE'

export interface SecurityEvent {
  id: string
  type: SecurityEventType
  voucherId: string | null
  establishmentId: string | null
  validationEventId: string | null
  details: Record<string, unknown> | null
  occurredAt: string
}

export interface ListSecurityEventsParams {
  type?: SecurityEventType
  voucherId?: string
  establishmentId?: string
  occurredFrom?: string
  occurredTo?: string
  sort?: string
  limit?: number
  offset?: number
}

/** `GET /security-events` — exige `canViewSecurityEvents`. Mais recente primeiro. */
export function listSecurityEvents(
  params: ListSecurityEventsParams = {},
): Promise<PageResult<SecurityEvent>> {
  const search = new URLSearchParams()
  if (params.type) search.set('type', params.type)
  if (params.voucherId) search.set('voucherId', params.voucherId)
  if (params.establishmentId) search.set('establishmentId', params.establishmentId)
  if (params.occurredFrom) search.set('occurredFrom', params.occurredFrom)
  if (params.occurredTo) search.set('occurredTo', params.occurredTo)
  if (params.sort) search.set('sort', params.sort)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))
  return apiRequest<PageResult<SecurityEvent>>(`/security-events?${search.toString()}`, {
    op: 'securityEvent.list',
  })
}
