import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { VerificationRequestInput, VerificationResult, Voucher } from '../types/voucher.types'

export interface IssueVoucherInput {
  beneficiaryId: string
  benefitId: string
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE'
}

export interface ListVouchersParams {
  establishment?: string
  status?: string
  search?: string
  limit?: number
  offset?: number
}

export async function listVouchers(params: ListVouchersParams = {}): Promise<PageResult<Voucher>> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.status) searchParams.set('status', params.status)
  if (params.search) searchParams.set('search', params.search)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Voucher> | Voucher[]>(
    `/vouchers${queryStr ? `?${queryStr}` : ''}`,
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

export function getVoucher(idOrCode: string): Promise<Voucher> {
  return apiRequest<Voucher>(`/vouchers/${idOrCode}`)
}

export function validateVoucher(input: VerificationRequestInput): Promise<VerificationResult> {
  return apiRequest<VerificationResult>('/verifications', {
    method: 'POST',
    body: input,
  })
}

export function issueVoucher(input: IssueVoucherInput): Promise<Voucher> {
  return apiRequest<Voucher>('/vouchers', {
    method: 'POST',
    body: {
      ...input,
      origin: input.origin ?? 'CORPORATE',
    },
  })
}
