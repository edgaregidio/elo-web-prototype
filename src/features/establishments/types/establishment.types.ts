/** Empresa (SPE) em que o parceiro foi classificado — `GET /establishments/{id}`. */
export interface EstablishmentCompany {
  id: string
  name: string
  acronym: string | null
}

export interface Establishment {
  id: string
  name: string
  document: string
  city: string
  segment: string
  active: boolean
  invoicePaymentTermDays: number | null
  /** Classificação por empresa cliente (PP-103) — `PUT /establishments/{id}/companies`. */
  companies: EstablishmentCompany[]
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
}
