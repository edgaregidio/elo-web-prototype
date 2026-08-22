export type VoucherStatus =
  'ISSUED' | 'AVAILABLE' | 'VALIDATED' | 'CONSUMED' | 'EXPIRED' | 'CANCELLED' | 'BLOCKED'

export interface BenefitSummary {
  id: string
  name: string
  /** `null` = sem valor próprio — ver `Benefit.valueTierCents`. */
  valueTierCents: number | null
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
  origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE' | string
  benefit?: BenefitSummary
  beneficiary?: BeneficiarySummary
  establishment?: EstablishmentSummary | null
  valueSnapshotCents: number
  issuedAt: string
  expiresAt: string
  validatedAt?: string | null
  consumedAt?: string | null
  qrKid?: string
  // Propriedades retrocompatíveis caso backend envie em flat
  benefitName?: string | null
  beneficiaryName?: string | null
  establishmentName?: string | null
  establishmentId?: string | null
}

export interface VerificationRequestInput {
  voucherCode: string
  idempotencyKey?: string
}

export interface VerificationResult {
  voucherId: string
  status: VoucherStatus
  validatedAt: string
}
