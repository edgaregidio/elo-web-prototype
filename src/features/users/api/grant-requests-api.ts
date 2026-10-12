import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'

export const GRANT_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
] as const

export type GrantRequestStatus = (typeof GRANT_REQUEST_STATUSES)[number]

/** `EXPIRED` é derivado pela API: um pedido pendente cujo `expiresAt` já passou. */
export interface GrantRequest {
  id: string
  userId: string
  permissions: PermissionFlag[]
  expiresAt: string
  justification: string
  requestedBy: string
  status: GrantRequestStatus
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
}

export interface CreateGrantRequestInput {
  permissions: PermissionFlag[]
  expiresAt: string
  justification: string
}

export function listGrantRequests(status?: GrantRequestStatus): Promise<PageResult<GrantRequest>> {
  const params = new URLSearchParams({ limit: '100' })
  if (status) params.set('status', status)
  return apiRequest<PageResult<GrantRequest>>(`/grant-requests?${params}`)
}

export function createGrantRequest(
  userId: string,
  input: CreateGrantRequestInput,
): Promise<GrantRequest> {
  return apiRequest<GrantRequest>(`/users/${userId}/grant-requests`, {
    method: 'POST',
    body: input,
  })
}

export function approveGrantRequest(id: string, note?: string): Promise<GrantRequest> {
  return apiRequest<GrantRequest>(`/grant-requests/${id}/approve`, {
    method: 'POST',
    body: note ? { note } : {},
  })
}

export function rejectGrantRequest(id: string, note?: string): Promise<GrantRequest> {
  return apiRequest<GrantRequest>(`/grant-requests/${id}/reject`, {
    method: 'POST',
    body: note ? { note } : {},
  })
}

export function cancelGrantRequest(id: string): Promise<GrantRequest> {
  return apiRequest<GrantRequest>(`/grant-requests/${id}/cancel`, { method: 'POST' })
}
