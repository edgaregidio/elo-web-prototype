import type { Voucher } from '../../vouchers/types/voucher.types'

export type ValidationMethod = 'QR' | 'CODE'

export type ValidationOutcome =
  | 'SUCCESS'
  | 'ALREADY_CONSUMED'
  | 'EXPIRED'
  | 'WRONG_ESTABLISHMENT'
  | 'UNKNOWN_CODE'
  | 'BLOCKED'

/** O que o campo entrega depois de normalizar: o QR íntegro OU o código. */
export type ScanInput =
  | { method: 'QR'; qr_payload: string }
  | { method: 'CODE'; code: string }

export type ReadVoucherRequest = ScanInput & {
  idempotency_key: string
  occurred_at: string
}

/** O voucher do `READ`: o mesmo do `GET /vouchers/{idOrCode}`, com `code` opcional (PP-590). */
export type ReadVoucherDetails = Omit<Voucher, 'code'> & { code?: string }

export interface ReadVoucherResult {
  idempotency_key: string
  validation_event_id: string
  outcome: ValidationOutcome
  replayed: boolean
  /** Só em recusa, quando a API (PP-523) devolve o motivo. */
  rejection_reason?: string
  /** Só num `SUCCESS` de `READ`. */
  voucher_details?: ReadVoucherDetails
}
