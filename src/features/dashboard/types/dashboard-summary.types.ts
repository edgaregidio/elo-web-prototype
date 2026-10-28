export interface EstablishmentSummaryDto {
  id: string
  name: string
  city?: string
}

export interface DashboardStatementSummary {
  period: string
  status: string
  /** `null` com recorte de empresa/sala (`structureFiltered`): o repasse não se divide. */
  totalDueCents: number | null
}

export interface EstablishmentDashboardSummary {
  establishment: EstablishmentSummaryDto
  /**
   * O `active` ATUAL do estabelecimento. A API lista o estabelecimento ativo
   * OU com extrato no período (PP-39); `false` só aparece no segundo caso —
   * um inativo que ainda tem números no período, somados normalmente.
   * Sempre presente aqui: `getDashboardSummary` completa com `true` quando a
   * API (anterior ao PP-39) não o envia.
   */
  active: boolean
  issuedCount: number
  consumedCount: number
  expiredCount: number
  /**
   * Consumos de referência quantitativa (PP-94), fora de `consumedCount`.
   * Opcional: a API anterior não manda.
   */
  quantitativeConsumedCount?: number
  quantitativeIssuedCount?: number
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
  /**
   * `true` com recorte de empresa/sala: contagens lidas dos vouchers visíveis
   * no recorte e todo `statements[].totalDueCents` vem `null`. Opcional: API anterior.
   */
  structureFiltered?: boolean
}

export interface DashboardSummaryParams {
  from?: string
  to?: string
  establishment?: string
  company?: string
  salesUnit?: string[]
}
