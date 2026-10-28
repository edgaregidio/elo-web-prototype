import type { Voucher, VoucherStatus } from '../../vouchers/types/voucher.types'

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

/**
 * O bloco `voucher` do resultado (só da própria unidade; ausente em `UNKNOWN_CODE`
 * e `WRONG_ESTABLISHMENT`). `code` é opcional (PP-593).
 */
export interface ValidationVoucherSummary {
  id: string
  code?: string
  benefit_name: string
  /** Centavos inteiros. */
  value_snapshot: number
  quantitative_reference?: boolean
  /** O status DEPOIS da tentativa. */
  status: VoucherStatus
}

export interface ReadVoucherResult {
  idempotency_key: string
  /** `null` só com `code: 'CODE_CONSUME_FORBIDDEN'` (lote misto): nada foi gravado. */
  validation_event_id: string | null
  /** Só num `BLOCKED` por falta de `canConsumeByCode` (PP-590); a Web manda lote de um evento e recebe 403. */
  code?: string
  outcome: ValidationOutcome
  replayed: boolean
  /** Só em recusa, quando a API (PP-523) devolve o motivo. */
  rejection_reason?: string
  /** Ausente em `UNKNOWN_CODE` e `WRONG_ESTABLISHMENT`. */
  voucher?: ValidationVoucherSummary
  /** Só em `READ` e só com `voucher` presente (também nas recusas). */
  voucher_details?: ReadVoucherDetails
}
