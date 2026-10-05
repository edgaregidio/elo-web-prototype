import { httpError, networkError, timeoutError } from '../../../lib/errors'
import { apiRequest, DEFAULT_TIMEOUT_MS, shouldNotifyHealth } from '../../../lib/api/api-client'
import { reportApiUnavailable } from '../../../lib/api/api-events'
import type { PageResult } from '../../../types/pagination.types'
import type { BeneficiaryKind } from '../../beneficiaries/types/beneficiary.types'
import type { VerificationRequestInput, VerificationResult, Voucher } from '../types/voucher.types'

export interface IssueVoucherInput {
  beneficiaryId: string
  benefitId: string
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE'
}

export interface ListVouchersParams {
  establishment?: string
  /** Filtra pelo CARIMBO do voucher, nunca pelo tipo atual do beneficiário. */
  beneficiaryKind?: BeneficiaryKind
  status?: string
  period?: string
  issuedFrom?: string
  issuedTo?: string
  consumedFrom?: string
  consumedTo?: string
  search?: string
  sort?: string
  limit?: number
  offset?: number
}

export async function listVouchers(params: ListVouchersParams = {}): Promise<PageResult<Voucher>> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.status) searchParams.set('status', params.status)
  if (params.beneficiaryKind) searchParams.set('beneficiaryKind', params.beneficiaryKind)
  if (params.period) searchParams.set('period', params.period)
  if (params.issuedFrom) searchParams.set('issuedFrom', params.issuedFrom)
  if (params.issuedTo) searchParams.set('issuedTo', params.issuedTo)
  if (params.consumedFrom) searchParams.set('consumedFrom', params.consumedFrom)
  if (params.consumedTo) searchParams.set('consumedTo', params.consumedTo)
  if (params.search) searchParams.set('search', params.search)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Voucher> | Voucher[]>(
    `/vouchers${queryStr ? `?${queryStr}` : ''}`,
    { op: 'voucher.list' },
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
  return apiRequest<Voucher>(`/vouchers/${idOrCode}`, { op: 'voucher.get' })
}

export function validateVoucher(input: VerificationRequestInput): Promise<VerificationResult> {
  return apiRequest<VerificationResult>('/verifications', {
    op: 'voucher.validate',
    method: 'POST',
    body: input,
  })
}

export function issueVoucher(input: IssueVoucherInput): Promise<Voucher> {
  return apiRequest<Voucher>('/vouchers', {
    op: 'voucher.issue',
    method: 'POST',
    body: {
      ...input,
      origin: input.origin ?? 'CORPORATE',
    },
  })
}

export interface SendVoucherEmailInput {
  voucherId: string
  email?: string
}

export interface SendVoucherEmailResponse {
  notificationId: string
}

export function sendVoucherEmail(input: SendVoucherEmailInput): Promise<SendVoucherEmailResponse> {
  return apiRequest<SendVoucherEmailResponse>(`/vouchers/${input.voucherId}/send-email`, {
    op: 'voucher.sendEmail',
    method: 'POST',
    body: input.email ? { email: input.email } : {},
  })
}

export async function downloadVoucherPdf(voucherId: string, filename?: string): Promise<void> {
  const tokens = (await import('../../auth/storage/token-storage')).getTokens()
  const { createRequestUrl } = await import('../../../lib/api/api-client')

  // Esta rota não passa por `apiRequest` — precisa de `Accept: application/pdf`
  // e de um blob na resposta —, mas precisa do mesmo tratamento de rede/timeout
  // e da mesma notificação de saúde (`reportApiUnavailable`), senão uma falha
  // de rede ou um 5xx aqui fica sem banner E sem toast (`isReportedGlobally`
  // decide pelo formato do erro, não por `reportApiUnavailable` ter rodado de
  // verdade).
  const timeoutController = new AbortController()
  let timedOut = false
  const timeoutId = window.setTimeout(() => {
    timedOut = true
    timeoutController.abort(new DOMException('Tempo limite da requisição excedido', 'TimeoutError'))
  }, DEFAULT_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(createRequestUrl(`/vouchers/${voucherId}/pdf`), {
      signal: timeoutController.signal,
      headers: {
        Accept: 'application/pdf',
        ...(tokens?.accessToken && { Authorization: `Bearer ${tokens.accessToken}` }),
      },
    })
  } catch (error) {
    const normalized = timedOut
      ? timeoutError('voucher.pdf', DEFAULT_TIMEOUT_MS)
      : networkError('voucher.pdf', error)
    reportApiUnavailable()
    throw normalized
  } finally {
    window.clearTimeout(timeoutId)
  }

  if (!response.ok) {
    let errorData: { code?: string; message?: string } | undefined
    try {
      errorData = await response.json()
    } catch {
      // A resposta de erro do PDF não é garantidamente JSON (a página de erro
      // HTML de um proxy, por exemplo) — `errorData` fica indefinido e o
      // catálogo resolve a mensagem só pelo par (operação, status).
    }

    // O erro é construído pela mesma fábrica de `api-client.ts`, para que o
    // texto venha do mesmo catálogo. As duas mensagens que existiam aqui,
    // escritas à mão, viraram entradas de catálogo: `VOUCHER_NOT_RENDERABLE`
    // na camada 1 e `voucher.pdf` 404 na camada 2.
    const error = httpError('voucher.pdf', response.status, {
      technicalMessage: errorData?.message ?? `HTTP ${response.status}`,
      code: errorData?.code,
      responseBody: errorData,
    })

    if (shouldNotifyHealth(error)) reportApiUnavailable()

    throw error
  }

  const blob = await response.blob()
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || `voucher-${voucherId.slice(0, 8)}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}
