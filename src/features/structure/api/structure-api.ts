import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { StructurePendingItem } from '../types/structure.types'

export interface ListStructurePendingParams {
  limit?: number
  offset?: number
}

/** `GET /structure/pending` — exige `canViewCompanyStructure`. */
export async function listStructurePending(
  params: ListStructurePendingParams = {},
): Promise<PageResult<StructurePendingItem>> {
  const searchParams = new URLSearchParams()
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<StructurePendingItem> | undefined>(
    `/structure/pending${queryStr ? `?${queryStr}` : ''}`,
    { op: 'structure.pending' },
  )
  return (
    response ?? { items: [], total: 0, limit: params.limit ?? 50, offset: params.offset ?? 0 }
  )
}
