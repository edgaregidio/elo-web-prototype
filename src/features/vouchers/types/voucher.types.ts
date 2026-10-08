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

export interface Voucher {
  id: string
  code: string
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
   * Voucher de REFERÊNCIA QUANTITATIVA (PP-94): brinde sem valor financeiro,
   * contado no extrato e nunca somado. É o carimbo da emissão
   * (o campo `...Snapshot` do voucher no banco), mas o fio o envia como
   * `quantitativeReference`. Opcional porque uma API anterior ao PP-94 não o
   * envia; a ausência vale "com valor". Leia por `isQuantitativeVoucher`.
   */
  quantitativeReference?: boolean
  /**
   * Se o valor aparece no PDF e no e-mail entregues ao cliente (PP-156). Só
   * informativo para a central, que sempre vê o valor. Ausente antes do
   * PP-156 chegar à API; a ausência não mostra selo nenhum.
   */
  showsValue?: boolean
  // Propriedades retrocompatíveis caso backend envie em flat
  benefitName?: string | null
  beneficiaryName?: string | null
  establishmentName?: string | null
  establishmentId?: string | null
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

export type TseState = 'MIRRORED' | 'WRITTEN' | 'PENDING' | 'SKIPPED' | 'FAILED' | 'NOT_APPLICABLE'

export interface VoucherTseInfo {
  state: TseState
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
