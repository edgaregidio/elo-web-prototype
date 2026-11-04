import { describe, expect, it } from 'vitest'
import { buildBatchEvents } from './build-batch-events'
import type { BatchItem } from './batch-queue-store'

const item = (n: number, occurredAt?: string): BatchItem => ({
  id: `v${n}`,
  idempotencyKey: `key-${n}`,
  scan: { method: 'QR', qr_payload: `qr-${n}` },
  addedAt: '2026-10-28T10:00:00.000Z',
  status: 'queued',
  occurredAt,
  voucher: { id: `v${n}` } as never,
})

describe('buildBatchEvents', () => {
  it('um evento por item, na ordem da fila, com a chave do item', () => {
    const events = buildBatchEvents([item(1), item(2), item(3)], '2026-10-28T12:00:00.000Z')
    expect(events).toEqual([
      {
        method: 'QR',
        qr_payload: 'qr-1',
        idempotency_key: 'key-1',
        occurred_at: '2026-10-28T12:00:00.000Z',
      },
      {
        method: 'QR',
        qr_payload: 'qr-2',
        idempotency_key: 'key-2',
        occurred_at: '2026-10-28T12:00:00.000Z',
      },
      {
        method: 'QR',
        qr_payload: 'qr-3',
        idempotency_key: 'key-3',
        occurred_at: '2026-10-28T12:00:00.000Z',
      },
    ])
  })

  it('reaproveita o occurred_at do primeiro envio e é determinística (nenhuma chave nova)', () => {
    const items = [item(1, '2026-10-28T11:00:00.000Z'), item(2)]
    const a = buildBatchEvents(items, '2026-10-28T12:00:00.000Z')
    const b = buildBatchEvents(items, '2026-10-28T12:00:00.000Z')
    expect(a[0].occurred_at).toBe('2026-10-28T11:00:00.000Z')
    expect(a).toEqual(b)
  })
})
