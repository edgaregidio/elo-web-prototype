export interface EstablishmentSummaryDto {
  id: string
  name: string
  city?: string
}

export interface DashboardStatementSummary {
  period: string
  status: string
  totalDueCents: number
}

export interface EstablishmentDashboardSummary {
  establishment: EstablishmentSummaryDto
  issuedCount: number
  consumedCount: number
  expiredCount: number
  usageRate: number | null
  exceptionRate: number | null
  /**
   * Quando este parceiro faturou pela última vez dentro do período consultado
   * (ISO 8601), ou `null` se nenhum statement do período teve consumo.
   */
  lastConsumptionAt: string | null
  statements: DashboardStatementSummary[]
}

export interface DashboardSummaryResponse {
  range: {
    from: string
    to: string
  }
  establishments: EstablishmentDashboardSummary[]
}

export interface DashboardSummaryParams {
  from?: string
  to?: string
}
