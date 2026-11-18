import type { BeneficiaryKind } from '../../beneficiaries/types/beneficiary.types'

export type VoucherStatus =
  'ISSUED' | 'AVAILABLE' | 'VALIDATED' | 'CONSUMED' | 'EXPIRED' | 'CANCELLED' | 'BLOCKED'

export interface BenefitSummary {
  id: string
  name: string
  /** Lista de valores do benefício — ver `Benefit.valueOptionsCents`. */
  valueOptionsCents?: number[]
  /** @deprecated Use `valueOptionsCents`. */
  valueTierCents?: number | null
  /** Benefício de referência quantitativa (PP-94). Ver `Benefit.quantitativeReference`. */
  quantitativeReference?: boolean
}

export interface BeneficiarySummary {
  id: string
  name: string
  email?: string | null
}

export interface EstablishmentSummary {
  id: string
  name: string
  city: string
}

/** `{ id, code }` de outro voucher — o bastante para linkar e mostrar. */
export interface VoucherRef {
  id: string
  code: string
}

export type VoucherCancelReason =
  'ELO_REPLACED' | 'TSE_REVERSED' | 'TSE_INVALIDATED' | 'TSE_DELETED' | 'ELO_CANCELLED'

/** O registro de um cancelamento (PP-131/PP-144). */
export interface VoucherCancellation {
  reason: VoucherCancelReason
  at: string | null
  /** Central que trocou/cancelou. `null` numa recusa do TSE, ou fora do escopo de quem lê. */
  byUserId: string | null
  /** O voucher que substituiu este. `null` fora de uma troca, ou fora do escopo. */
  replacedBy: VoucherRef | null
  /** Motivo em texto livre de `POST /vouchers/{id}/cancel`. Só `ELO_CANCELLED` carrega. */
  justification: string | null
}

export interface Voucher {
  id: string
  /** Ausente sem `canConsumeByCode` (PP-593): use `VoucherCode`, nunca interpole. */
  code?: string
  status: VoucherStatus
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE' | 'TSE_SYNC'
  benefit?: BenefitSummary
  beneficiary?: BeneficiarySummary
  establishment?: EstablishmentSummary | null
  valueSnapshotCents: number
  /** A empresa que emitiu (carimbo). */
  issuerCompany?: { id: string; name: string }
  /** A sala de vendas (só voucher de casal). */
  salesUnit?: { id: string; name: string } | null
  /** Mês de competência do consumo (`AAAA-MM`). */
  consumedPeriod?: string | null
  issuedAt: string
  expiresAt: string
  validatedAt?: string | null
  consumedAt?: string | null
  qrKid?: string
  /**
   * O tipo do beneficiário NO MOMENTO DA EMISSÃO — carimbo, não join.
   * Se o beneficiário mudar de natureza depois, o histórico do voucher não
   * muda; é por isso que a listagem filtra por aqui e não pelo estado atual
   * do beneficiário.
   */
  beneficiaryKind?: BeneficiaryKind
  /**
   * Voucher de REFERÊNCIA QUANTITATIVA (PP-94): entra no extrato para ser
   * contado, nunca para ser somado — o valor dele não é devido ao parceiro.
   * O nome é o do contrato da API (`VoucherResponseDto.quantitativeReference`).
   * A web lia `quantitativeReferenceSnapshot` (a coluna da entidade), que a
   * API nunca mandou: toda cortesia aparecia como paga (review high PP-26).
   * Opcional porque uma API anterior ao PP-94 não o envia; a ausência vale
   * "com valor". Leia por `isQuantitativeVoucher`.
   */
  /**
   * Nome da flag no extrato do parceiro (coluna da entidade). A API de vouchers manda
   * `quantitativeReference`; leia sempre por `isQuantitativeVoucher`, que aceita os dois.
   */
  quantitativeReferenceSnapshot?: boolean
  quantitativeReference?: boolean
  /**
   * Se o valor aparece no PDF e no e-mail entregues ao cliente (PP-156). Só
   * informativo para a central, que sempre vê o valor. Ausente antes do
   * PP-156 chegar à API; a ausência não mostra selo nenhum.
   */
  showsValue?: boolean
  /**
   * O `idcasal` do casal no TSE (PP-381/PP-382) — não o uuid interno de
   * `beneficiary.id`, nem o `tseId` do PRÓPRIO voucher (`GET
   * /vouchers/:id/tse`). Só em `GET /vouchers/:idOrCode` (detalhe); a lista
   * não traz. Nulo pra PJ ou pra casal sem origem no TSE.
   */
  beneficiaryTseId?: string | null
  // Propriedades retrocompatíveis caso backend envie em flat
  benefitName?: string | null
  beneficiaryName?: string | null
  establishmentName?: string | null
  establishmentId?: string | null
  /** PP-144: o voucher que este substituiu (`replaceVoucherId` na emissão), ou `null`. */
  replaces?: VoucherRef | null
  /** PP-144: por que, quando e por quem foi cancelado, e o voucher que o substituiu. */
  cancellation?: VoucherCancellation | null
  /** PP-144: a justificativa escrita na emissão. Só a central enxerga; parceiro vê `null`. */
  issueJustification?: string | null
}

/**
 * Um voucher ativo do beneficiário (PP-144) — o item de
 * `GET /beneficiaries/{id}/active-vouchers`.
 */
export interface ActiveVoucherItem {
  id: string
  code: string
  status: VoucherStatus
  benefit: { id: string; name: string }
  establishment: { id: string; name: string } | null
  issuedAt: string
  expiresAt: string
}

export interface ActiveVouchersResult {
  active: ActiveVoucherItem[]
  /** Se uma emissão NOVA (sem `replaceVoucherId`) exigiria justificativa. */
  justificationRequired: boolean
}

export type TimelineKind =
  | 'ISSUED'
  | 'READ'
  | 'RESERVED'
  | 'CONSUMED'
  | 'CONSUMPTION_REATTRIBUTED'
  | 'REVERTED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REJECTED'

export interface TimelineItem {
  kind: TimelineKind
  occurredAt: string
  recordedAt: string | null
  actor: { id: string; name: string | null } | null
  establishmentId: string | null
  method: 'QR' | 'CODE' | 'MANUAL' | null
  offline: boolean | null
  outcome: string | null
  reason: string | null
  details: Record<string, unknown> | null
  /**
   * True só no CONSUMED cujo consumo foi substituído por uma reatribuição
   * (ADR-0011): o lado deslocado, mantido para o registro. O consumo vigente é
   * o CONSUMED com `superseded: false`. False em todos os outros itens.
   * Obrigatório no contrato; a API anterior não mandava o campo, e a Web trata
   * a ausência como `false` (ver `isSuperseded`).
   */
  superseded: boolean
}

export interface VoucherTimeline {
  items: TimelineItem[]
  /** Há mais eventos do que os 500 devolvidos. */
  truncated: boolean
}

export type NotificationStatus = 'SENT' | 'FAILED' | 'SKIPPED_NO_CONTACT' | 'SKIPPED_DISABLED'

export interface VoucherNotification {
  id: string
  notificationId: string
  channel: 'EMAIL' | 'WHATSAPP'
  template: string
  recipient: string
  recipientSource: string | null
  status: NotificationStatus
  detail: string | null
  providerRef: string | null
  attemptedAt: string
  requestedBy: { id: string; name: string | null } | null
}

export type ValidationAction = 'VALIDATE' | 'CONSUME' | 'READ'
export type ValidationMethod = 'QR' | 'CODE' | 'MANUAL'
export type ValidationOutcome =
  'SUCCESS' | 'ALREADY_CONSUMED' | 'EXPIRED' | 'WRONG_ESTABLISHMENT' | 'UNKNOWN_CODE' | 'BLOCKED'

export interface VoucherValidation {
  id: string
  action: ValidationAction
  method: ValidationMethod
  outcome: ValidationOutcome
  occurredAt: string
  establishment: { id: string; name: string } | null
  offline: boolean
}

export type TseState = 'MIRRORED' | 'WRITTEN' | 'PENDING' | 'SKIPPED' | 'FAILED' | 'NOT_APPLICABLE'

export interface VoucherTseInfo {
  state: TseState
  /**
   * PP-879: o identificador público do brinde no TSE (`casalbrinde.codigobrinde`),
   * em geral com 21–22 dígitos — vem tanto para voucher emitido no Elo quanto
   * para voucher espelhado do TSE. NÃO é o código de 6 caracteres do voucher
   * (`Voucher.code`). Opcional: API anterior à PP-879 não manda o campo, e
   * `undefined` vale o mesmo que `null`.
   */
  giftCode?: string | null
  source: { system: string; sourceId: string; syncVersion: number } | null
  issuanceWrite: {
    requestedAt: string
    settledAt: string | null
    applied: boolean | null
    tseId: string | null
    error: string | null
    skippedReason: string | null
  } | null
  consumptionWriteback: {
    requestedAt: string
    settledAt: string | null
    applied: boolean | null
    error: string | null
  } | null
}
