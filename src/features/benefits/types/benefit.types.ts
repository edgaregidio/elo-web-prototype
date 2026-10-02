/*
 * Ordem de deploy: API antes da Web (rollout elo-api → gav-tse → web).
 * `CreateBenefitInput`/`UpdateBenefitInput.valueOptionsCents`, o sortKey
 * 'valueOptionsCents' (pages/Benefits.tsx) e o `valueCents` da emissão só
 * existem na API da lista de valores. Dois cenários, que não se confundem:
 *  - API ANTIGA (ordem invertida, Web nova antes da API): sort e criação dão
 *    400; na edição e na emissão o whitelist do ValidationPipe remove o campo
 *    desconhecido (`valueOptionsCents`, `valueCents`) e a API responde 200
 *    sem mudar nada — descarte silencioso.
 *  - API NOVA: `UpdateBenefitDto` declara `valueOptionsCents`, mas
 *    `CatalogService.update` → `assertOnlyEloOwnedFields('BENEFIT', …)`
 *    responde 409 TSE_OWNED_RESOURCE_READ_ONLY para QUALQUER benefício
 *    (nome, valores, estabelecimento e validade são do TSE). Editar esses
 *    campos não funciona: limitação conhecida, pendente de decisão do dono.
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

export interface UpdateBenefitInput {
  name?: string
  valueOptionsCents?: number[]
  eligibleKinds?: BeneficiaryKind[]
  establishmentId?: string | null
  defaultValidityDays?: number | null
}
