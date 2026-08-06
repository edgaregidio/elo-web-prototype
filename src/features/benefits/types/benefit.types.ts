export interface EstablishmentSummary {
  id: string
  name: string
  city?: string
}

export interface Benefit {
  id: string
  name: string
  valueTierCents: number
  establishment: EstablishmentSummary | null
  establishmentId?: string | null
  defaultValidityDays: number | null
  displayLabel?: string
  createdAt: string
  updatedAt: string
}

export interface CreateBenefitInput {
  name: string
  valueTierCents: number
  establishmentId?: string | null
  defaultValidityDays?: number | null
}

export interface UpdateBenefitInput {
  name?: string
  valueTierCents?: number
  establishmentId?: string | null
  defaultValidityDays?: number | null
}
