import type { BeneficiaryKind } from '../../beneficiaries/types/beneficiary.types'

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
  /**
   * Para quais tipos de beneficiário este benefício pode ser EMITIDO pela
   * plataforma. Ausente numa resposta antiga; a UI trata como "ambos", que é
   * o padrão do backend. Emitir para um tipo fora desta lista recebe 422
   * `BENEFIT_NOT_ELIGIBLE_FOR_KIND`.
   *
   * Não vale para o espelho do TSE: o que o legado já emitiu é fato
   * consumado e entra independentemente desta regra.
   */
  eligibleKinds?: BeneficiaryKind[]
  displayLabel?: string
  createdAt: string
  updatedAt: string
}

export interface CreateBenefitInput {
  name: string
  valueTierCents: number
  eligibleKinds?: BeneficiaryKind[]
  establishmentId?: string | null
  defaultValidityDays?: number | null
}

export interface UpdateBenefitInput {
  name?: string
  valueTierCents?: number
  eligibleKinds?: BeneficiaryKind[]
  establishmentId?: string | null
  defaultValidityDays?: number | null
}
