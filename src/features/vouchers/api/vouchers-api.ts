import { httpError } from '../../../lib/errors'
import { apiRequest, downloadFile } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import type { ApiOperation } from '../../../lib/errors/operations'
import { downloadBlob } from '../../../lib/download'
import type { PageResult } from '../../../types/pagination.types'
import type { BeneficiaryKind } from '../../beneficiaries/types/beneficiary.types'
import type {
  ActiveVouchersResult,
  Voucher,
  VoucherNotification,
  VoucherTimeline,
  VoucherTseInfo,
  VoucherValidation,
} from '../types/voucher.types'

export interface IssueVoucherInput {
  beneficiaryId: string
  benefitId: string
  /** Omitida, a API grava `INTERNAL` (emissão comum). */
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
  /**
   * Justificativa da emissão (PP-144). Obrigatória para beneficiário CASAL
   * (sempre), para PJ a partir do segundo voucher ativo e em toda troca
   * (`replaceVoucherId`) — sem ela a API recusa 422 `JUSTIFICATION_REQUIRED`.
   * 15 a 500 caracteres depois de aparar os espaços das pontas.
   */
  justification?: string
  /**
   * O voucher ativo do mesmo beneficiário que esta emissão substitui (PP-144).
   * O anterior é cancelado (`ELO_REPLACED`) na mesma transação da nova
   * emissão; exige `justification`. Só emissor da central pode usar este
   * campo (403 `REPLACE_RESTRICTED_TO_CENTRAL` para um token de parceiro).
   */
  replaceVoucherId?: string
}

export interface ListVouchersParams {
  establishment?: string
  /** Recorte de estrutura (PP-105): empresa e salas (repetidas na URL). Só a lista. */
  company?: string
  salesUnit?: string[]
  /** Filtra pelo CARIMBO do voucher, nunca pelo tipo atual do beneficiário. */
  beneficiaryKind?: BeneficiaryKind
  /** Contém o texto, sem caixa (PP-598). */
  beneficiaryEmail?: string
  /** Telefone do casal em E.164 (`+5562999999999`); sem normalizar, a API responde 400 (PP-598). */
  beneficiaryPhone?: string
  /**
   * Tipo de valor (PP-94/PP-95): `true` só os de referência quantitativa,
   * `false` só os com valor. Omitido, não restringe.
   */
  quantitative?: boolean
  /**
   * Um valor, ou mais de um para pedir vários (PP-415: "Disponíveis" pede
   * `['ISSUED', 'AVAILABLE']` — os dois têm o mesmo rótulo na lista). O
   * parâmetro é repetido na URL para cada valor; a API já aceita isso
   * (`multi: true` no filtro de status).
   */
  status?: string | string[]
  period?: string
  issuedFrom?: string
  issuedTo?: string
  consumedFrom?: string
  consumedTo?: string
  /** Início inclusivo / fim exclusivo (ISO 8601) de `cancellation.at`. */
  cancelledFrom?: string
  cancelledTo?: string
  search?: string
  sort?: string
  limit?: number
  offset?: number
  /**
   * Pede o bloco `totals` — contagem e soma do recorte FILTRADO INTEIRO, não
   * da página (PP-58). Omitido, a resposta é idêntica à de sempre e nenhuma
   * agregação roda no servidor; ver `VoucherTotals`.
   */
  withTotals?: boolean
  /**
   * Qual tela está pedindo (PP-327). `detailed_statement` marca a consulta do
   * extrato detalhado, a única que deixa linha de log na API — `withTotals`
   * sozinho não diz isso, a visão do parceiro também o manda. Não muda nada
   * na resposta, e o export não aceita o parâmetro.
   */
  view?: 'detailed_statement'
}

/**
 * O bloco `totals` de `GET /vouchers?withTotals=true` (PP-58). `sumCents`
 * ausente — nunca zero — para quem não detém permissão de agregado
 * monetário; a tela do extrato detalhado só é alcançável por quem detém
 * `canViewDetailedStatement` (que expõe agregado), então na prática o campo
 * sempre chega lá, mas o tipo continua honesto sobre o contrato da API.
 */
export interface VoucherTotals {
  count: number
  sumCents?: number
  quantitativeCount: number
}

export type ListVouchersResult = PageResult<Voucher> & { totals?: VoucherTotals }

/**
 * Os filtros de recorte compartilhados por `listVouchers` e
 * `downloadVoucherExport` — a serialização vive AQUI, uma vez só, para os
 * dois nunca divergirem silenciosamente quando um filtro novo entrar em
 * `ListVouchersParams`/`VoucherExportParams` e for esquecido num dos dois.
 */
function appendVoucherFilters(
  searchParams: URLSearchParams,
  params: Pick<
    ListVouchersParams,
    | 'establishment'
    | 'status'
    | 'beneficiaryKind'
    | 'beneficiaryEmail'
    | 'beneficiaryPhone'
    | 'quantitative'
    | 'period'
    | 'salesUnit'
    | 'issuedFrom'
    | 'issuedTo'
    | 'consumedFrom'
    | 'consumedTo'
    | 'cancelledFrom'
    | 'cancelledTo'
    | 'search'
  >,
): void {
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.status) {
    for (const status of Array.isArray(params.status) ? params.status : [params.status]) {
      searchParams.append('status', status)
    }
  }
  if (params.beneficiaryKind) searchParams.set('beneficiaryKind', params.beneficiaryKind)
  if (params.beneficiaryEmail) searchParams.set('beneficiaryEmail', params.beneficiaryEmail)
  if (params.beneficiaryPhone) searchParams.set('beneficiaryPhone', params.beneficiaryPhone)
  if (params.quantitative !== undefined) {
    searchParams.set('quantitative', String(params.quantitative))
  }
  if (params.period) searchParams.set('period', params.period)
  if (params.issuedFrom) searchParams.set('issuedFrom', params.issuedFrom)
  if (params.issuedTo) searchParams.set('issuedTo', params.issuedTo)
  if (params.consumedFrom) searchParams.set('consumedFrom', params.consumedFrom)
  if (params.consumedTo) searchParams.set('consumedTo', params.consumedTo)
  if (params.cancelledFrom) searchParams.set('cancelledFrom', params.cancelledFrom)
  if (params.cancelledTo) searchParams.set('cancelledTo', params.cancelledTo)
  if (params.search) searchParams.set('search', params.search)
}

export async function listVouchers(params: ListVouchersParams = {}): Promise<ListVouchersResult> {
  const searchParams = new URLSearchParams()
  appendVoucherFilters(searchParams, params)
  if (params.company) searchParams.set('company', params.company)
  for (const unit of params.salesUnit ?? []) searchParams.append('salesUnit', unit)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  if (params.withTotals) searchParams.set('withTotals', 'true')
  if (params.view) searchParams.set('view', params.view)

  const queryStr = searchParams.toString()
  const response = await apiRequest<ListVouchersResult | Voucher[]>(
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
    totals: response.totals,
  }
}

/**
 * `/vouchers/<id>` com o id/código codificado como UM segmento: "/", "?" e
 * "#" não escapam da rota. "." e ".." não têm codificação que os salve (o
 * URL trata `%2e` como ponto e resolveria o segmento), então são recusados
 * como 404 pelo mesmo catálogo de `op` — nenhum voucher tem esse id ou
 * código. Lança: quem chama é `async` (ou usa dentro de um), e o erro vira
 * rejeição da promise.
 */
function voucherPath(op: ApiOperation, idOrCode: string, suffix = ''): string {
  if (idOrCode === '.' || idOrCode === '..') {
    throw httpError(op, 404, {
      technicalMessage: `id/código "${idOrCode}" é um segmento de path traversal, nunca um voucher`,
    })
  }
  return `/vouchers/${encodeURIComponent(idOrCode)}${suffix}`
}

export async function getVoucher(idOrCode: string): Promise<Voucher> {
  return apiRequest<Voucher>(voucherPath('voucher.get', idOrCode), { op: 'voucher.get' })
}

/** 403 = o usuário não vê a seção; 404 = voucher fora do escopo. */
export async function getVoucherTimeline(id: string): Promise<VoucherTimeline> {
  return apiRequest<VoucherTimeline>(voucherPath('voucher.timeline', id, '/timeline'), {
    op: 'voucher.timeline',
  })
}

export async function getVoucherNotifications(id: string): Promise<VoucherNotification[]> {
  return apiRequest<VoucherNotification[]>(
    voucherPath('voucher.notifications', id, '/notifications'),
    { op: 'voucher.notifications' },
  )
}

export async function getVoucherValidations(id: string): Promise<VoucherValidation[]> {
  return apiRequest<VoucherValidation[]>(voucherPath('voucher.validations', id, '/validations'), {
    op: 'voucher.validations',
  })
}

export async function getVoucherTse(id: string): Promise<VoucherTseInfo> {
  return apiRequest<VoucherTseInfo>(voucherPath('voucher.tse', id, '/tse'), { op: 'voucher.tse' })
}

export function issueVoucher(input: IssueVoucherInput): Promise<Voucher> {
  return apiRequest<Voucher>('/vouchers', {
    op: 'voucher.issue',
    method: 'POST',
    body: input,
  })
}

export interface CancelVoucherInput {
  voucherId: string
  reason: string
}

/** `POST /vouchers/{id}/cancel` (PP-131/PP-448): cancelamento restrito, sem reemissão. */
export function cancelVoucher(input: CancelVoucherInput): Promise<Voucher> {
  return apiRequest<Voucher>(voucherPath('voucher.cancel', input.voucherId, '/cancel'), {
    op: 'voucher.cancel',
    method: 'POST',
    body: { reason: input.reason },
  })
}

/**
 * `GET /beneficiaries/{id}/active-vouchers` (PP-144): o que a tela de emissão
 * precisa para decidir entre trocar um voucher ativo ou emitir mais um —
 * mesma semântica do corpo do 422 `JUSTIFICATION_REQUIRED` de `issueVoucher`.
 */
export function getBeneficiaryActiveVouchers(beneficiaryId: string): Promise<ActiveVouchersResult> {
  return apiRequest<ActiveVouchersResult>(
    `/beneficiaries/${encodeURIComponent(beneficiaryId)}/active-vouchers`,
    { op: 'beneficiary.activeVouchers' },
  )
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
  return apiRequest<SendVoucherEmailResponse>(
    voucherPath('voucher.sendEmail', input.voucherId, '/send-email'),
    {
      op: 'voucher.sendEmail',
      method: 'POST',
      body: input.email ? { email: input.email } : {},
    },
  )
}

export async function downloadVoucherPdf(voucherId: string, filename?: string): Promise<void> {
  // Pelo api-client (resposta `Blob`): token vencido é renovado e a
  // requisição refeita, como em qualquer outra chamada autenticada — e o
  // mesmo caminho de `reportApiUnavailable()`/timeout do resto do app, sem
  // duplicar nada aqui.
  const path = voucherPath('voucher.pdf', voucherId, '/pdf')
  const failure = 'Não foi possível baixar o PDF do voucher.'
  let blob: unknown
  try {
    blob = await apiRequest<unknown>(path, {
      op: 'voucher.pdf',
      blob: true,
      headers: { Accept: 'application/pdf' },
      // Gerar o PDF pode demorar; a falha aparece só nesta ação, sem o aviso
      // global de "API fora do ar".
      timeoutMs: 60_000,
      skipHealthNotification: true,
    })
  } catch (error) {
    throw new Error(
      error instanceof ApiError && error.code === 'VOUCHER_NOT_RENDERABLE'
        ? 'Este voucher não pode ser gerado em PDF (somente vouchers ISSUED ou AVAILABLE).'
        : failure,
      { cause: error },
    )
  }
  // 204 (ou corpo que não é arquivo) não tem o que baixar.
  if (!(blob instanceof Blob)) throw new Error(failure)

  try {
    downloadBlob(blob, filename || `voucher-${voucherId.slice(0, 8)}.pdf`)
  } catch (error) {
    throw new Error(failure, { cause: error })
  }
}

export type VoucherExportFormat = 'pdf' | 'xlsx'

/**
 * `GET /vouchers/export` (PP-72, extrato detalhado): baixa o MESMO recorte
 * filtrado que `listVouchers` leria para os mesmos parâmetros — nunca
 * reconstrua o arquivo no cliente a partir das linhas já carregadas, porque
 * o total do rodapé cobre o filtro inteiro e o arquivo tem que bater com ele
 * (ver o comentário de `ExportVouchersService` no backend).
 *
 * `params` aceita os mesmos filtros de `ListVouchersParams`, exceto
 * `limit`/`offset`/`withTotals`/`view` e `sort`. Os quatro primeiros a API
 * recusa com 400: o export não pagina (o arquivo cobre o recorte inteiro),
 * sempre inclui o total e registra o próprio pedido no log. `sort` a API
 * aceita; é a Web que não o manda, e o arquivo sai na ordem padrão do servidor.
 */
export type VoucherExportParams = Omit<
  ListVouchersParams,
  'limit' | 'offset' | 'withTotals' | 'sort' | 'view'
>

export async function downloadVoucherExport(
  format: VoucherExportFormat,
  params: VoucherExportParams = {},
  filename?: string,
): Promise<void> {
  const searchParams = new URLSearchParams()
  searchParams.set('format', format)
  appendVoucherFilters(searchParams, params)

  const accept =
    format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

  // `downloadFile` passa por `apiRequest`, que já lança `ApiError` com
  // `status`/`code` do corpo — a tradução NÃO acontece aqui. Antes esta função escolhia a frase que o
  // operador leria, e preferia `errorData.message` — a prosa do backend, que
  // é INGLESA — à alternativa em português logo ao lado. A camada de API não
  // fala com o operador: quem decide a frase é a tela, com
  // `describeApiError`, como em todo o resto do repo.
  //
  // O download em si é o MESMO de `downloadAccountExport`: `downloadFile`
  // revoga a blob URL só no próximo tick — revogar no tick do `click()` pode
  // cancelar o download no Firefox.
  await downloadFile(
    `/vouchers/export?${searchParams.toString()}`,
    accept,
    filename || `extrato-detalhado.${format}`,
    { op: 'voucher.export' },
  )
}
