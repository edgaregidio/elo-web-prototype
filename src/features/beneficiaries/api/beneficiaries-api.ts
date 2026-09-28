import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type {
  Beneficiary,
  BeneficiaryKind,
  CompanyClassification,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from '../types/beneficiary.types'

export interface ListBeneficiariesParams {
  search?: string
  sort?: string
  /** Filtra por tipo de beneficiário (Casal / PJ). */
  kind?: BeneficiaryKind
  /** Só faz sentido junto de `kind: 'COMPANY'`. Lista = parâmetro repetido (PP-100). */
  classification?: CompanyClassification | CompanyClassification[]
  limit?: number
  offset?: number
}

export async function listBeneficiaries(
  params: ListBeneficiariesParams = {},
): Promise<PageResult<Beneficiary>> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.kind) searchParams.set('kind', params.kind)
  const classifications = params.classification === undefined
    ? []
    : Array.isArray(params.classification) ? params.classification : [params.classification]
  for (const c of classifications) searchParams.append('classification', c)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Beneficiary> | Beneficiary[]>(
    `/beneficiaries${queryStr ? `?${queryStr}` : ''}`,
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
