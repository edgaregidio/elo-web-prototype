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

export interface CreateEstablishmentInput {
  name: string
  document: string
  city: string
  segment: string
  active?: boolean
  // null limpa o prazo ("sem prazo acordado"); a API aceita ambos no PATCH
  // (o campo é @IsOptional() e a coluna é anulável).
  invoicePaymentTermDays?: number | null
}

export type UpdateEstablishmentInput = Partial<CreateEstablishmentInput>
