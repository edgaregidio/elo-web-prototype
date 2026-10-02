import { apiRequest } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import type { PageResult } from '../../../types/pagination.types'
import type { BeneficiaryKind } from '../../beneficiaries/types/beneficiary.types'
import type {
  Voucher,
  VoucherNotification,
  VoucherTimeline,
  VoucherTseInfo,
} from '../types/voucher.types'

export interface IssueVoucherInput {
  beneficiaryId: string
  benefitId: string
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE'
  /**
   * A empresa a carimbar em `issuerCompany`. Só é necessária quando quem
   * emite tem vínculo em mais de uma empresa (senão 422
   * `ISSUER_COMPANY_REQUIRED`); com uma só, a API deduz.
   */
  issuerCompanyId?: string
  /**
   * A sala de vendas a carimbar em `salesUnit`. SÓ para beneficiário CASAL —
   * para PJ informá-la é 400. Com uma única sala efetiva no vínculo, a API
   * deduz; com mais de uma e sem este campo, 422 `SALES_UNIT_REQUIRED`.
   */
  salesUnitId?: string
  /**
   * O valor escolhido entre `valueOptionsCents` do benefício. Obrigatório
   * quando há vários (422 `VOUCHER_VALUE_REQUIRED`); com um só, omitir.
   */
  valueCents?: number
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

/**
 * `/vouchers/<id>` com o id/código codificado como UM segmento: "/", "?" e
 * "#" não escapam da rota. "." e ".." não têm codificação que os salve (o
 * URL trata `%2e` como ponto e resolveria o segmento), então são recusados
 * como 404 — nenhum voucher tem esse id ou código. Lança: quem chama é
 * `async` (ou usa dentro de um), e o erro vira rejeição da promise.
 */
function voucherPath(idOrCode: string, suffix = ''): string {
  if (idOrCode === '.' || idOrCode === '..') {
    throw new ApiError({ message: 'Voucher não encontrado.', status: 404 })
  }
  return `/vouchers/${encodeURIComponent(idOrCode)}${suffix}`
}

export async function getVoucher(idOrCode: string): Promise<Voucher> {
  return apiRequest<Voucher>(voucherPath(idOrCode))
}

/** 403 = o usuário não vê a seção; 404 = voucher fora do escopo. */
export async function getVoucherTimeline(id: string): Promise<VoucherTimeline> {
  return apiRequest<VoucherTimeline>(voucherPath(id, '/timeline'))
}

export async function getVoucherNotifications(id: string): Promise<VoucherNotification[]> {
  return apiRequest<VoucherNotification[]>(voucherPath(id, '/notifications'))
}

export async function getVoucherTse(id: string): Promise<VoucherTseInfo> {
  return apiRequest<VoucherTseInfo>(voucherPath(id, '/tse'))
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

export interface SendVoucherEmailInput {
  voucherId: string
  email?: string
}

export interface SendVoucherEmailResponse {
  notificationId: string
}

export async function sendVoucherEmail(
  input: SendVoucherEmailInput,
): Promise<SendVoucherEmailResponse> {
  return apiRequest<SendVoucherEmailResponse>(voucherPath(input.voucherId, '/send-email'), {
    method: 'POST',
    body: input.email ? { email: input.email } : {},
  })
}

export async function downloadVoucherPdf(voucherId: string, filename?: string): Promise<void> {
  const path = voucherPath(voucherId, '/pdf')
  const tokens = (await import('../../auth/storage/token-storage')).getTokens()
  const { createRequestUrl } = await import('../../../lib/api/api-client')

  const response = await fetch(createRequestUrl(path), {
    headers: {
      Accept: 'application/pdf',
      ...(tokens?.accessToken && { Authorization: `Bearer ${tokens.accessToken}` }),
    },
  })

  if (!response.ok) {
    let errorData: any
    try {
      errorData = await response.json()
    } catch {
      // PDF error responses aren't guaranteed to be JSON (e.g. an upstream
      // proxy's HTML error page) — errorData stays undefined and the
      // generic fallback message below is used.
    }
    const msg =
      errorData?.code === 'VOUCHER_NOT_RENDERABLE'
        ? 'Este voucher não pode ser gerado em PDF (somente vouchers ISSUED ou AVAILABLE).'
        : 'Não foi possível baixar o PDF do voucher.'
    throw new Error(msg)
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
