import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { Benefit, CreateBenefitInput, UpdateBenefitInput } from '../types/benefit.types'

export interface ListBenefitsParams {
  establishment?: string
  segment?: boolean
  search?: string
  sort?: string
  limit?: number
  offset?: number
}

export async function listBenefits(params: ListBenefitsParams = {}): Promise<PageResult<Benefit>> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.segment !== undefined) searchParams.set('segment', String(params.segment))
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Benefit> | Benefit[]>(
    `/benefits${queryStr ? `?${queryStr}` : ''}`,
    { op: 'benefit.list' },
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

export function getBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, { op: 'benefit.get' })
}

export function createBenefit(input: CreateBenefitInput): Promise<Benefit> {
  return apiRequest<Benefit>('/benefits', {
    op: 'benefit.create',
    method: 'POST',
    body: input,
  })
}

export function updateBenefit(id: string, input: UpdateBenefitInput): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    op: 'benefit.update',
    method: 'PATCH',
    body: input,
  })
}

export function removeBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    op: 'benefit.remove',
    method: 'DELETE',
  })
}
