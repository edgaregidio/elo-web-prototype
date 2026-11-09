export interface EstablishmentSummaryDto {
  id: string
  name: string
  city?: string
}

export interface DashboardStatementSummary {
  period: string
  status: string
  /**
   * `null` quando a resposta é lida ao vivo (`structureFiltered`): o repasse é
   * por estabelecimento e não se divide. AUSENTE — nunca 0 nem `null` — para
   * quem não tem acesso ao extrato detalhado (PP-773); a API anterior sempre
   * o manda. Ausência é "sem valor", nunca zero (PP-829).
   */
  totalDueCents?: number | null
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
  /**
   * Consumos de referência quantitativa (PP-94) no período, fora de
   * `consumedCount`. Ausente numa API anterior ao PP-94; a ausência vale zero.
   */
  quantitativeConsumedCount?: number
  /**
   * Emissões de referência quantitativa (PP-94) no período: um SUBCONJUNTO de
   * `issuedCount`. A taxa de uso da API as tira do denominador; ausente numa
   * API anterior ao PP-94, vale zero.
   */
  quantitativeIssuedCount?: number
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
  /**
   * `true` quando os números são lidos ao vivo dos vouchers visíveis, não do
   * extrato: com recorte de empresa/sala OU (PP-758) para a central limitada
   * por vínculo a empresas/salas, mesmo sem filtro nenhum. Todo
   * `statements[].totalDueCents` vem então `null` (ou ausente, PP-773).
   * Opcional: API anterior.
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
