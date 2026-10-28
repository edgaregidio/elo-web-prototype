import { apiRequest } from '../../../lib/api/api-client'
import type {
  AgingResponse,
  ByBenefitResponse,
  DashboardSeriesPoint,
  PayoutsParams,
  PayoutsResponse,
  RankingParams,
  RankingResponse,
  ReportScopeParams,
  UsageParams,
  UsageResponse,
} from '../types/reports.types'

/**
 * Serializa o recorte comum. `salesUnit` vai repetido (`?salesUnit=a&salesUnit=b`),
 * como a API espera de um array; parâmetro vazio nunca entra na URL.
 */
function scopeSearchParams(params: ReportScopeParams): URLSearchParams {
  const searchParams = new URLSearchParams()
  if (params.from) searchParams.set('from', params.from)
  if (params.to) searchParams.set('to', params.to)
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.company) searchParams.set('company', params.company)
  for (const unit of params.salesUnit ?? []) searchParams.append('salesUnit', unit)
  return searchParams
}

function withQuery(path: string, searchParams: URLSearchParams): string {
  const query = searchParams.toString()
  return query ? `${path}?${query}` : path
}

/** Série mensal, com os meses vazios preenchidos com zero pela própria API. */
export async function getDashboardSeries(
  params: ReportScopeParams = {},
): Promise<DashboardSeriesPoint[]> {
  const response = await apiRequest<DashboardSeriesPoint[] | undefined>(
    withQuery('/dashboard/series', scopeSearchParams(params)),
    { op: 'dashboard.series' },
  )
  return Array.isArray(response) ? response : []
}

/**
 * Taxa de uso e tempo até o uso. A rota NÃO aceita empresa, sala nem
 * parceiro: só o intervalo (obrigatório) e o agrupamento.
 */
export function getUsage(params: UsageParams): Promise<UsageResponse> {
  const searchParams = new URLSearchParams({ from: params.from, to: params.to })
  if (params.groupBy) searchParams.set('groupBy', params.groupBy)
  return apiRequest<UsageResponse>(withQuery('/reports/usage', searchParams), {
    op: 'reports.usage',
  })
}

/** Repasse por parceiro ou por empresa. `groupBy=establishment` com empresa/sala dá 400. */
export function getPayouts(params: PayoutsParams = {}): Promise<PayoutsResponse> {
  const searchParams = scopeSearchParams(params)
  if (params.groupBy) searchParams.set('groupBy', params.groupBy)
  return apiRequest<PayoutsResponse>(withQuery('/reports/payouts', searchParams), {
    op: 'reports.payouts',
  })
}

export function getRanking(params: RankingParams = {}): Promise<RankingResponse> {
  const searchParams = scopeSearchParams(params)
  if (params.orderBy) searchParams.set('orderBy', params.orderBy)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  return apiRequest<RankingResponse>(withQuery('/reports/ranking', searchParams), {
    op: 'reports.ranking',
  })
}

export function getByBenefit(params: ReportScopeParams = {}): Promise<ByBenefitResponse> {
  return apiRequest<ByBenefitResponse>(
    withQuery('/reports/by-benefit', scopeSearchParams(params)),
    { op: 'reports.byBenefit' },
  )
}

/** Posição de hoje: a rota só aceita o parceiro, sem período nem estrutura. */
export function getAging(params: { establishment?: string } = {}): Promise<AgingResponse> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  return apiRequest<AgingResponse>(withQuery('/reports/aging', searchParams), {
    op: 'reports.aging',
  })
}
