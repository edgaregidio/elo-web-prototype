import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type {
  AttachStatementInput,
  ListStatementsParams,
  StatementDetail,
  StatementListItem,
  TransitionStatementInput,
} from '../types/statement.types'

/**
 * Uma pagina de extratos.
 *
 * Devolvia `StatementListItem[]`, jogando fora o `total` que o backend ja
 * mandava — e como a antiga página do parceiro chamava sem `limit`, pegava
 * os 50 do padrao do servidor e truncava em silencio.
 */
export async function listStatements(
  params: ListStatementsParams = {},
): Promise<PageResult<StatementListItem>> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.period) searchParams.set('period', params.period)
  if (params.periodFrom) searchParams.set('periodFrom', params.periodFrom)
  if (params.periodTo) searchParams.set('periodTo', params.periodTo)
  if (Array.isArray(params.status)) {
    for (const status of params.status) searchParams.append('status', status)
  } else if (params.status) {
    searchParams.set('status', params.status)
  }
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const query = searchParams.toString()
  const response = await apiRequest<StatementListItem[] | PageResult<StatementListItem>>(
    `/statements${query ? `?${query}` : ''}`,
  )

  if (Array.isArray(response)) {
    return { items: response, total: response.length, limit: params.limit ?? 0, offset: 0 }
  }
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0 }
}

export function getStatementDetail(id: string): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`)
}

export function transitionStatement(
  id: string,
  input: TransitionStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}`, {
    method: 'PATCH',
    body: input,
  })
}

export function attachStatementDocument(
  id: string,
  input: AttachStatementInput,
): Promise<StatementDetail> {
  return apiRequest<StatementDetail>(`/statements/${id}/attachment`, {
    method: 'POST',
    body: input,
  })
}
