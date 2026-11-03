import type { ReadVoucherRequest } from '../types/validation.types'
import type { BatchItem } from './batch-queue-store'

/**
 * Um `CONSUME` por item da fila, na ordem da fila (a resposta é casada por
 * posição). Função pura: a `idempotency_key` é a que o item trouxe desde a
 * entrada — nunca se gera uma aqui. O `occurred_at` é o do primeiro envio do
 * item, quando já houve um; senão, o da confirmação.
 */
export function buildBatchEvents(
  items: readonly BatchItem[],
  confirmedAt: string,
): ReadVoucherRequest[] {
  return items.map((item) => ({
    ...item.scan,
    idempotency_key: item.idempotencyKey,
    occurred_at: item.occurredAt ?? confirmedAt,
  }))
}
