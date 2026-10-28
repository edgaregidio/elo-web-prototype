import { apiRequest } from '../../../lib/api/api-client'
import type { ReadVoucherRequest, ReadVoucherResult } from '../types/validation.types'

/**
 * A leitura do balcão: `POST /validations` com `action: 'READ'`. Não consome
 * nem reserva o voucher. `offline: false` sempre — a API recusa `offline: true`
 * num `READ`.
 */
export function readVoucher(request: ReadVoucherRequest): Promise<ReadVoucherResult> {
  return apiRequest<ReadVoucherResult>('/validations', {
    method: 'POST',
    op: 'validation.read',
    body: { ...request, action: 'READ', offline: false },
  })
}
