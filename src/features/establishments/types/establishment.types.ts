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
  invoicePaymentTermDays?: number
}

export type UpdateEstablishmentInput = Partial<CreateEstablishmentInput>
