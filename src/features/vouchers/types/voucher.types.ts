export type VoucherStatus =
  | "ISSUED"
  | "AVAILABLE"
  | "VALIDATED"
  | "CONSUMED"
  | "EXPIRED"
  | "CANCELLED"
  | "BLOCKED";

export interface Voucher {
  id: string;
  code: string;
  status: VoucherStatus;
  valueSnapshotCents: number;
  benefitId: string;
  benefitName?: string | null;
  beneficiaryId: string;
  beneficiaryName?: string | null;
  establishmentId: string | null;
  establishmentName?: string | null;
  issuedAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedPeriod: string | null;
  origin?: string | null;
  qrKid?: string | null;
  validatedAt?: string | null;
}


export interface ValidationRequestInput {
  voucherCode: string;
  idempotencyKey?: string;
}

export interface ValidationResult {
  voucherId: string;
  status: VoucherStatus;
  validatedAt: string;
}
