/**
 * Contratos de `GET /dashboard/series` e `GET /reports/*` (PP-401/PP-402,
 * catalog `docs/openapi/voucher-api.json`). Os campos em R$ são OPCIONAIS:
 * a API os omite (nunca manda 0 nem null) para quem não tem acesso ao
 * extrato detalhado (PP-71) — a tela decide a coluna pela presença do campo.
 */

/** O recorte comum: intervalo `YYYY-MM` e a estrutura (empresa/salas/parceiro). */
export interface ReportScopeParams {
  from?: string
  to?: string
  establishment?: string
  company?: string
  salesUnit?: string[]
}

export interface ReportsRange {
  from: string
  to: string
}

export interface DashboardSeriesPoint {
  period: string
  issued: number
  consumed: number
  expired: number
  cancelled: number
  /**
   * `null` com leitura ao vivo (recorte de empresa/sala, ou a central limitada
   * por vínculo, PP-758): o repasse é por parceiro e não se divide. AUSENTE
   * para quem não tem acesso ao extrato detalhado (PP-773): ausência é "sem
   * valor", nunca zero (PP-829).
   */
  consumedValueCents?: number | null
  quantitativeCount: number
}

export type UsageGroupBy = 'period' | 'salesUnit'

export interface UsageParams {
  /** Obrigatórios na API. */
  from: string
  to: string
  groupBy?: UsageGroupBy
}

export interface UsageRow {
  groupKey: string
  /** Fração 0–1; `null` sem nenhum emitido no grupo. */
  usageRate: number | null
  medianDaysToUse: number | null
  p90DaysToUse: number | null
}

export interface UsageResponse {
  range: ReportsRange
  rows: UsageRow[]
  totals: Omit<UsageRow, 'groupKey'>
}

export type PayoutsGroupBy = 'establishment' | 'company'

export interface PayoutsParams extends ReportScopeParams {
  groupBy?: PayoutsGroupBy
}

export interface PayoutsRow {
  /** id do parceiro ou da empresa, conforme `groupBy` — sem nome. */
  groupKey: string
  totalDueCents?: number
}

export interface PayoutsResponse {
  range: ReportsRange
  rows: PayoutsRow[]
  totals: { totalDueCents?: number }
  /**
   * PP-752: `true` quando a conta é recortada por empresa/sala e
   * `groupBy=establishment` saiu do consumo ao vivo dos vouchers que ela vê,
   * sem as exceções — não do extrato. Ausente em respostas antigas.
   */
  structureFiltered?: boolean
}

export interface RankingParams extends ReportScopeParams {
  orderBy?: 'value' | 'count'
  /** 1–50. */
  limit?: number
}

export interface RankingRow {
  /** id do parceiro — sem nome. */
  establishment: string
  count: number
  value?: number
}

export interface RankingResponse {
  range: ReportsRange
  rows: RankingRow[]
  /** Soma só das linhas devolvidas (o top N), não do escopo inteiro. */
  totals: { count: number; value?: number }
}

export interface ByBenefitRow {
  benefitId: string
  benefitName: string
  issued: number
  consumed: number
  quantitativeCount: number
}

export interface ByBenefitResponse {
  range: ReportsRange
  rows: ByBenefitRow[]
  totals: { issued: number; consumed: number; quantitativeCount: number }
}

export type AgingBucket = '0-30' | '31-60' | '60+'

export interface AgingRow {
  bucket: AgingBucket
  count: number
  totalDueCents?: number
}

export interface AgingResponse {
  rows: AgingRow[]
  totals: { count: number; totalDueCents?: number }
  /** PP-752: mesmo sentido de `PayoutsResponse.structureFiltered`. */
  structureFiltered?: boolean
}
