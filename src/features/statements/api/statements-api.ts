import { apiRequest } from '../../../lib/api/api-client'
import type {
  AttachStatementInput,
  ListStatementsParams,
  StatementDetail,
  StatementListItem,
  TransitionStatementInput,
} from '../types/statement.types'

export async function listStatements(
  params: ListStatementsParams = {},
): Promise<StatementListItem[]> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.period) searchParams.set('period', params.period)
  if (params.status) searchParams.set('status', params.status)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const query = searchParams.toString()
  const response = await apiRequest<StatementListItem[] | { items: StatementListItem[] }>(
    `/statements${query ? `?${query}` : ''}`,
    { op: 'statement.list' },
  )
  return Array.isArray(response) ? response : (response?.items ?? [])
}

export function getStatementDetail(id: string): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`, { op: 'statement.get' })
}

export function transitionStatement(
  id: string,
  input: TransitionStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`, {
    op: 'statement.transition',
    method: 'PATCH',
    body: input,
  })
}

export function attachStatementDocument(
  id: string,
  input: AttachStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}/attachment`, {
    op: 'statement.attach',
    method: 'POST',
    body: input,
  })
}
