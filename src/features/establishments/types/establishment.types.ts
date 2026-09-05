export interface Establishment {
  id: string
  name: string
  document: string
  city: string
  segment: string
  active: boolean
  pixKey: string | null
  featureFlags: Record<string, boolean> | null
  invoicePaymentTermDays: number | null
  createdAt: string
  updatedAt: string
}

export interface CreateEstablishmentInput {
  name: string
  document: string
  city: string
  segment: string
  pixKey?: string
  featureFlags?: Record<string, boolean>
  active?: boolean
  // null limpa o prazo ("sem prazo acordado"); a API aceita ambos no PATCH
  // (o campo é @IsOptional() e a coluna é anulável).
  invoicePaymentTermDays?: number | null
}

export type UpdateEstablishmentInput = Partial<CreateEstablishmentInput>
