/** Empresa (SPE) em que o parceiro foi classificado — `GET /establishments/{id}`. */
export interface EstablishmentCompany {
  id: string
  name: string
  acronym: string | null
}

/**
 * Empresa da GAV contra a qual o parceiro fatura (PP-66). `null` na resposta
 * também quando a empresa configurada está fora do recorte de quem lê ou
 * perdeu o CNPJ — a API não distingue os casos.
 */
export interface EstablishmentBillingCompany {
  id: string
  name: string
  /** CNPJ sem formatação. */
  document: string
}

export interface Establishment {
  id: string
  name: string
  document: string
  city: string
  segment: string
  active: boolean
  invoicePaymentTermDays: number | null
  billingCompany: EstablishmentBillingCompany | null
  /** Classificação por empresa cliente (PP-103) — `PUT /establishments/{id}/companies`. */
  companies: EstablishmentCompany[]
  /**
   * Dia de fechamento CONFIGURADO (PP-65); `null` = último dia do mês. Com
   * troca agendada já é o dia novo, que só vale a partir de
   * `statementClosingDayEffectiveFrom` — o dia vigente vem de
   * `/statement-windows`.
   */
  statementClosingDay: number | null
  statementClosingDayEffectiveFrom: string | null
  /** Fim EXCLUSIVO (UTC) do período corrente — ver `closingDateOf`. */
  nextStatementCloseAt: string
  createdAt: string
  updatedAt: string
}

/**
 * Edição = SÓ o que é do Elo (PP-497): o prazo da fatura. Cadastro, status e
 * demais dados são do TSE e a API recusa com 409 TSE_OWNED_RESOURCE_READ_ONLY.
 * `null` limpa o prazo ("sem prazo acordado").
 */
export interface UpdateEstablishmentInput {
  invoicePaymentTermDays?: number | null
  // null desfaz a configuração (PP-66); empresa sem CNPJ é 422
  // `BILLING_COMPANY_WITHOUT_DOCUMENT`.
  billingCompanyId?: string | null
}
