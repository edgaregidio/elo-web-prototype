export interface EstablishmentSummary {
  id: string
  name: string
  city?: string
}

export interface Benefit {
  id: string
  name: string
  /**
   * `null` = o benefício não tem valor próprio. Não é zero: o valor mora em
   * outro lugar. Para o catálogo espelhado do TSE isso é a regra e não a
   * exceção — o preço está na linha do presente, não no tipo dele.
   *
   * Emitir contra um destes recebe 422 `BENEFIT_NOT_PRICED`, então a tela de
   * emissão não deve oferecê-los.
   */
  valueTierCents: number | null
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
