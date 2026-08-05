import { apiRequest } from '../../../lib/api/api-client'
import type { Benefit, CreateBenefitInput, UpdateBenefitInput } from '../types/benefit.types'

export async function listBenefits(params?: {
  establishment?: string
  segment?: boolean
  search?: string
  sort?: string
  limit?: number
  offset?: number
}): Promise<Benefit[]> {
  const searchParams = new URLSearchParams()
  if (params?.establishment) searchParams.set('establishment', params.establishment)
  if (params?.segment !== undefined) searchParams.set('segment', String(params.segment))
  if (params?.search) searchParams.set('search', params.search)
  if (params?.sort) searchParams.set('sort', params.sort)
  if (params?.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params?.offset !== undefined) searchParams.set('offset', String(params.offset))
  const queryStr = searchParams.toString()

  const response = await apiRequest<Benefit[] | { items: Benefit[] }>(
    `/benefits${queryStr ? `?${queryStr}` : ''}`,
  )
  return Array.isArray(response) ? response : (response?.items ?? [])
}

export function getBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`)
}

export function createBenefit(input: CreateBenefitInput): Promise<Benefit> {
  return apiRequest<Benefit>('/benefits', {
    method: 'POST',
    body: input,
  })
}

export function updateBenefit(id: string, input: UpdateBenefitInput): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    method: 'PATCH',
    body: input,
  })
}

export function removeBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    method: 'DELETE',
  })
}
