import { apiRequest } from '../../../lib/api/api-client'
import type { ValidationRequestInput, ValidationResult, Voucher } from '../types/voucher.types'

export interface IssueVoucherInput {
  beneficiaryId: string
  benefitId: string
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE'
}

export async function listVouchers(params?: {
  establishment?: string
  status?: string
}): Promise<Voucher[]> {
  const searchParams = new URLSearchParams()
  if (params?.establishment) searchParams.set('establishment', params.establishment)
  if (params?.status) searchParams.set('status', params.status)
  const queryStr = searchParams.toString()

  const response = await apiRequest<Voucher[] | { items: Voucher[] }>(
    `/vouchers${queryStr ? `?${queryStr}` : ''}`,
  )
  return Array.isArray(response) ? response : (response?.items ?? [])
}

export function getVoucher(idOrCode: string): Promise<Voucher> {
  return apiRequest<Voucher>(`/vouchers/${idOrCode}`)
}

export function validateVoucher(input: ValidationRequestInput): Promise<ValidationResult> {
  return apiRequest<ValidationResult>('/validations', {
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
