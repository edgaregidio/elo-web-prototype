import type { ListBeneficiariesParams } from '../api/beneficiaries-api'
import type { BeneficiaryKind, CompanyClassification } from '../types/beneficiary.types'

export type BeneficiaryListPresetId = 'pj' | 'casais' | 'funcionarios'
export type BeneficiaryColumnId =
  'beneficiary' | 'couple' | 'document' | 'classification' | 'phone' | 'sync' | 'actions'

/**
 * Uma "página" de brindes (PP-100): a separação PJ / Casais / Funcionários é
 * de TELA, não de entidade — funcionário é um PJ com
 * `classification=EMPLOYEE` (ADR-0025). O filtro `fixed` nunca vai para a
 * URL nem vira chip: é mesclado na consulta por `queryParamsFor`.
 */
export interface BeneficiaryListPreset {
  id: BeneficiaryListPresetId
  title: string
  subtitle: string
  fixed: { kind: BeneficiaryKind; classification?: readonly CompanyClassification[] }
  columns: readonly BeneficiaryColumnId[]
  /** Filtro opcional de classificação (só PJ): valores permitidos. */
  classificationFilter: readonly CompanyClassification[] | null
  create: { label: string; classification: CompanyClassification } | null
  /** `destinationTitle`: nome da lista para onde a linha vai (toast e diálogo). */
  reclassify: { to: CompanyClassification; label: string; destinationTitle: string } | null
  /** Cabeçalho da coluna `document` ("CNPJ", "Documento"). */
  documentHeader: string
  /** Selo ao lado do título da página, se houver. */
  badge?: string
  /** Título do modal de edição ("Editar PJ", "Editar casal"...). */
  editTitle: string
  /** Texto da tabela vazia. */
  emptyMessage: string
}

const PJ_TITLE = 'Prestadores PJ'
const FUNCIONARIOS_TITLE = 'Funcionários'

export const BENEFICIARY_LIST_PRESETS = {
  pj: {
    id: 'pj',
    title: PJ_TITLE,
    subtitle: 'Prestadores PJ parceiros e os que ainda não foram classificados.',
    fixed: { kind: 'COMPANY', classification: ['PARTNER', 'UNKNOWN'] },
    columns: ['beneficiary', 'document', 'classification', 'phone', 'sync', 'actions'],
    classificationFilter: ['PARTNER', 'UNKNOWN'],
    create: { label: 'Novo PJ', classification: 'UNKNOWN' },
    reclassify: {
      to: 'EMPLOYEE',
      label: 'Classificar como funcionário',
      destinationTitle: FUNCIONARIOS_TITLE,
    },
    documentHeader: 'CNPJ',
    editTitle: 'Editar PJ',
    emptyMessage: 'Nenhum PJ encontrado.',
  },
  casais: {
    id: 'casais',
    title: 'Casais',
    subtitle: 'Casais sincronizados do TSE.',
    fixed: { kind: 'COUPLE' },
    columns: ['couple', 'phone', 'sync', 'actions'],
    classificationFilter: null,
    create: null,
    reclassify: null,
    documentHeader: 'Documento',
    badge: 'Sincronizado do TSE',
    editTitle: 'Editar casal',
    emptyMessage: 'Nenhum casal encontrado.',
  },
  funcionarios: {
    id: 'funcionarios',
    title: FUNCIONARIOS_TITLE,
    subtitle: 'Funcionários da GAV que recebem brinde.',
    fixed: { kind: 'COMPANY', classification: ['EMPLOYEE'] },
    columns: ['beneficiary', 'document', 'sync', 'actions'],
    classificationFilter: null,
    create: { label: 'Novo funcionário', classification: 'EMPLOYEE' },
    reclassify: {
      to: 'PARTNER',
      label: 'Classificar como parceiro',
      destinationTitle: PJ_TITLE,
    },
    documentHeader: 'Documento',
    editTitle: 'Editar funcionário',
    emptyMessage: 'Nenhum funcionário encontrado.',
  },
} as const satisfies Record<BeneficiaryListPresetId, BeneficiaryListPreset>

/**
 * Parâmetros da consulta: estado da URL + preset. O `kind` da URL é sempre
 * descartado (vale o do preset); a `classification` da URL só substitui a
 * lista fixa quando é um dos valores que o preset permite filtrar — qualquer
 * outro valor é ignorado e vale o preset.
 */
export function queryParamsFor(
  preset: BeneficiaryListPreset,
  urlParams: ListBeneficiariesParams,
): ListBeneficiariesParams {
  const { kind: _kind, classification: urlClass, ...rest } = urlParams
  const allowed = preset.classificationFilter
  const chosen = typeof urlClass === 'string' && allowed?.includes(urlClass) ? [urlClass] : null
  const fixedClass = preset.fixed.classification
  return {
    ...rest,
    kind: preset.fixed.kind,
    ...(chosen
      ? { classification: chosen }
      : fixedClass
        ? { classification: [...fixedClass] }
        : {}),
  }
}
