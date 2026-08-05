import { apiRequest } from '../../../lib/api/api-client'
import type {
  Beneficiary,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from '../types/beneficiary.types'

export async function listBeneficiaries(params?: {
  search?: string
  sort?: string
  limit?: number
  offset?: number
}): Promise<Beneficiary[]> {
  const searchParams = new URLSearchParams()
  if (params?.search) searchParams.set('search', params.search)
  if (params?.sort) searchParams.set('sort', params.sort)
  if (params?.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params?.offset !== undefined) searchParams.set('offset', String(params.offset))
  const queryStr = searchParams.toString()

  const response = await apiRequest<Beneficiary[] | { items: Beneficiary[] }>(
    `/beneficiaries${queryStr ? `?${queryStr}` : ''}`,
  )
  return Array.isArray(response) ? response : (response?.items ?? [])
}

export function getBeneficiary(id: string): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`)
}

export function createBeneficiary(input: CreateBeneficiaryInput): Promise<Beneficiary> {
  return apiRequest<Beneficiary>('/beneficiaries', {
    method: 'POST',
    body: input,
  })
}

export function updateBeneficiary(id: string, input: UpdateBeneficiaryInput): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`, {
    method: 'PATCH',
    body: input,
  })
}

export function removeBeneficiary(id: string): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`, {
    method: 'DELETE',
  })
}
