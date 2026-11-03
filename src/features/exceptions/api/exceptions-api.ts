import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'

export interface EstablishmentSummary {
  id: string
  name: string
  city: string
}

export interface UserSummary {
  id: string
  name: string | null
}

/** `OPEN` é o estado inicial; os três seguintes são `ExceptionDecision` (backend). */
export type ExceptionStatus = 'OPEN' | 'APPROVED' | 'REJECTED' | 'SETTLED_PARTIAL'
export type ExceptionDecision = 'APPROVED' | 'REJECTED' | 'SETTLED_PARTIAL'

/**
 * Uma exceção manual, como a API devolve — ver `ExceptionResponseDto`
 * (`pagana-catalog-apps/apps/voucher-api/src/exception/dto/exception-response.dto.ts`).
 * O bloco de adjudicação (`decision`…`adjudicatedAt`) é tudo-ou-nada: ausente
 * enquanto `OPEN`.
 */
export interface ManualException {
  id: string
  protocolCode: string
  provisionalCode: boolean
  establishment: EstablishmentSummary
  valueClaimedCents: number
  note: string
  attachmentKeys: string[]
  status: ExceptionStatus
  openedByUser: UserSummary | null
  openedAt: string
  recordedAt: string
  offline: boolean
  supersedesExceptionId?: string
  decision?: ExceptionDecision
  valueSettledCents?: number
  reason?: string
  period?: string
  adjudicatedByUser?: UserSummary | null
  adjudicatedAt?: string
}

export interface ExceptionListItem extends ManualException {
  codeDuplicated: boolean
}

export type ExceptionAttachmentStatus = 'PRESENT' | 'ABSENT' | 'UNAVAILABLE'

export interface ExceptionAttachment {
  key: string
  /** Disponibilidade do arquivo (PP-62). Some numa API antiga: leia por
   * `exceptionAttachmentAvailability`. */
  status?: ExceptionAttachmentStatus
  /** `STORAGE_UNAVAILABLE` quando `status` é `UNAVAILABLE`. */
  error?: string
  /** Obsoleto: ausente em `UNAVAILABLE`. Nunca leia direto. */
  present?: boolean
  viewUrl?: string
}

export interface ExceptionDetail extends ManualException {
  attachments: ExceptionAttachment[]
}

export interface ListExceptionsParams {
  establishment?: string
  /** Um ou vários; vira `status=A&status=B` (multi no backend). */
  status?: ExceptionStatus | readonly ExceptionStatus[]
  /** Mês de ADJUDICAÇÃO (`YYYY-MM`) — nunca devolve `OPEN` nem `REJECTED`. */
  period?: string
  /** Intervalo em `openedAt` (o incidente), não a adjudicação. */
  openedFrom?: string
  openedTo?: string
  sort?: string
  limit?: number
  offset?: number
}

export function listExceptions(
  params: ListExceptionsParams = {},
): Promise<PageResult<ExceptionListItem>> {
  const search = new URLSearchParams()
  if (params.establishment) search.set('establishment', params.establishment)
  for (const status of normalizeMulti(params.status)) search.append('status', status)
  if (params.period) search.set('period', params.period)
  if (params.openedFrom) search.set('openedFrom', params.openedFrom)
  if (params.openedTo) search.set('openedTo', params.openedTo)
  if (params.sort) search.set('sort', params.sort)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))
  return apiRequest<PageResult<ExceptionListItem>>(`/exceptions?${search.toString()}`, {
    op: 'exception.list',
  })
}

export function getException(id: string): Promise<ExceptionDetail> {
  return apiRequest<ExceptionDetail>(`/exceptions/${id}`, { op: 'exception.get' })
}

export interface AdjudicateExceptionInput {
  decision: ExceptionDecision
  /** Obrigatório só em `SETTLED_PARTIAL`; proibido em `APPROVED`/`REJECTED`. */
  valueSettledCents?: number
  /** Obrigatório só em `REJECTED` (regra de produto; a API aceita opcional). */
  reason?: string
}

export function adjudicateException(
  id: string,
  input: AdjudicateExceptionInput,
): Promise<ManualException> {
  return apiRequest<{ exception: ManualException }>(`/exceptions/${id}`, {
    op: 'exception.adjudicate',
    method: 'PATCH',
    body: input,
  }).then((res) => res.exception)
}

function normalizeMulti(value: unknown): readonly ExceptionStatus[] {
  if (value === undefined) return []
  const list = Array.isArray(value) ? value : [value]
  return list as readonly ExceptionStatus[]
}
