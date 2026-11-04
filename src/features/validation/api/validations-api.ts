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

/**
 * A baixa: `POST /validations` com `action: 'CONSUME'`. A `idempotency_key` é a
 * da conferência: repetida depois de uma falha de rede, devolve o que ficou
 * gravado (`replayed: true`) em vez de um `ALREADY_CONSUMED` da própria entrega.
 */
export function consumeVoucher(request: ReadVoucherRequest): Promise<ReadVoucherResult> {
  return apiRequest<ReadVoucherResult>('/validations', {
    method: 'POST',
    op: 'validation.consume',
    body: { ...request, action: 'CONSUME', offline: false },
  })
}

/**
 * A baixa em lote: um único `POST /validations` com um array de eventos
 * `CONSUME` (até 100). A API processa cada evento na própria transação e
 * responde um array na mesma ordem; cada evento repete a `idempotency_key` do
 * seu item, então reenviar devolve o resultado gravado (`replayed: true`).
 */
export function consumeBatch(
  requests: ReadonlyArray<ReadVoucherRequest>,
): Promise<ReadVoucherResult[]> {
  return apiRequest<ReadVoucherResult[]>('/validations', {
    method: 'POST',
    op: 'validation.consume',
    body: requests.map((request) => ({ ...request, action: 'CONSUME', offline: false })),
  })
}
