/*
 * Ordem de deploy: API antes da Web (rollout elo-api → gav-tse → web).
 * `CreateBenefitInput.valueOptionsCents`, o sortKey 'valueOptionsCents'
 * (lista de benefícios) e o `valueCents` da emissão só existem na API da lista
 * de valores. Contra a API ANTIGA (ordem invertida): sort e criação dão 400; o
 * `valueCents` da emissão é removido pelo whitelist do ValidationPipe e a API
 * responde 200 sem considerá-lo (descarte silencioso).
 *
 * Edição: só `eligibleKinds` (ver `UpdateBenefitInput`). Os demais campos são
 * do TSE e aparecem somente leitura no formulário de edição.
 * Sem fallback de escrita, de propósito — ver o plano de 2026-10-01.
 */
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
   * A lista de valores possíveis do benefício, em centavos (≥ 1, crescente).
   * Opcional NO TIPO por um release: uma resposta antiga da API pode não
   * trazê-la — use `valueOptionsOf`, que cai para `valueTierCents`.
   */
  valueOptionsCents?: number[]
  /**
   * @deprecated Substituído por `valueOptionsCents`. Com um só valor na lista
   * é esse valor; com vários, `null`.
   */
  valueTierCents?: number | null
  /**
   * Benefício de referência quantitativa (PP-94): brinde sem valor financeiro,
   * com `valueOptionsCents` vazio. Ausente numa API anterior ao PP-94, e a
   * ausência vale "com valor". Leia por `isQuantitativeBenefit`.
   */
  quantitativeReference?: boolean
  /**
   * Se o valor aparece no voucher entregue ao cliente (PP-156). Ausente antes
   * do PP-156; só `false` mostra o selo "Valor oculto ao cliente".
   */
  showsValue?: boolean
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
  valueOptionsCents: number[]
  eligibleKinds?: BeneficiaryKind[]
  establishmentId?: string | null
  defaultValidityDays?: number | null
}

/**
 * Edição = SÓ elegibilidade (decisão do dono, 02/10/2026). Nome, lista de
 * valores, estabelecimento e validade são do TSE: a API recusa qualquer um
 * deles com 409 TSE_OWNED_RESOURCE_READ_ONLY (`assertOnlyEloOwnedFields`,
 * ELO_OWNED_FIELDS.BENEFIT = ['eligibleKinds']). O tipo não deixa enviá-los.
 */
export interface UpdateBenefitInput {
  eligibleKinds: BeneficiaryKind[]
}
