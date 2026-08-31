import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type {
  CreateEstablishmentInput,
  Establishment,
  UpdateEstablishmentInput,
} from '../types/establishment.types'

export interface ListEstablishmentsParams {
  active?: boolean
  city?: string
  segment?: string
  search?: string
  sort?: string
  limit?: number
  offset?: number
}

export async function listEstablishments(
  params: ListEstablishmentsParams = {},
): Promise<PageResult<Establishment>> {
  const searchParams = new URLSearchParams()
  if (params.active !== undefined) searchParams.set('active', String(params.active))
  if (params.city) searchParams.set('city', params.city)
  if (params.segment) searchParams.set('segment', params.segment)
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Establishment> | Establishment[]>(
    `/establishments${queryStr ? `?${queryStr}` : ''}`,
    { op: 'establishment.list' },
  )

  if (!response) {
    return {
      items: [],
      total: 0,
      limit: params.limit ?? 50,
      offset: params.offset ?? 0,
    }
  }

  if (Array.isArray(response)) {
    return {
      items: response,
      total: response.length,
      limit: params.limit ?? response.length,
      offset: params.offset ?? 0,
    }
  }

  return {
    items: response.items ?? [],
    total: response.total ?? 0,
    limit: response.limit ?? params.limit ?? 50,
    offset: response.offset ?? params.offset ?? 0,
  }
}

export function getEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, { op: 'establishment.get' })
}

export function createEstablishment(input: CreateEstablishmentInput): Promise<Establishment> {
  return apiRequest<Establishment>('/establishments', {
    op: 'establishment.create',
    method: 'POST',
    body: input,
  })
}

export function updateEstablishment(
  id: string,
  input: UpdateEstablishmentInput,
): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    op: 'establishment.update',
    method: 'PATCH',
    body: input,
  })
}

export function deactivateEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    op: 'establishment.deactivate',
    method: 'DELETE',
  })
}
