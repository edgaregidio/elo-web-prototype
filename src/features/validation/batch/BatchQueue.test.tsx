import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BatchQueue } from './BatchQueue'
import type { BatchItem } from './batch-queue-store'

const item = (n: number, extra: Partial<BatchItem['voucher']> = {}): BatchItem => ({
  id: `v${n}`,
  idempotencyKey: `k${n}`,
  scan: { method: 'QR', qr_payload: `qr${n}` },
  addedAt: '2026-10-28T10:00:00.000Z',
  status: 'queued',
  voucher: {
    id: `v${n}`,
    benefit: { id: 'b', name: `Brinde ${n}` },
    beneficiary: { id: 'c', name: `Cliente ${n}` },
    valueSnapshotCents: 1999,
    expiresAt: '2026-12-31T12:00:00.000Z',
    ...extra,
  } as BatchItem['voucher'],
})

describe('BatchQueue', () => {
  it('lista vazia mostra a instrução', () => {
    render(<BatchQueue items={[]} />)
    expect(screen.getByText(/A fila está vazia/)).toBeInTheDocument()
  })

  it('uma linha por item, na ordem, com brinde, cliente, valor e estado', () => {
    render(<BatchQueue items={[item(1), item(2)]} highlightId="v2" />)
    const rows = within(screen.getByRole('list', { name: 'Fila do lote' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Brinde 1')
    expect(rows[0]).toHaveTextContent('Cliente 1')
    expect(rows[0]).toHaveTextContent(/R\$\s*19,99/)
    expect(rows[0]).toHaveTextContent('Na fila')
    expect(rows[0]).not.toHaveAttribute('data-highlight')
    expect(rows[1]).toHaveAttribute('data-highlight', 'true')
  })

  it('cortesia aparece como "Cortesia", não como R$ 0,00', () => {
    render(<BatchQueue items={[item(1, { valueSnapshotCents: 0, quantitativeReference: true })]} />)
    expect(screen.getByText('Cortesia')).toBeInTheDocument()
  })
})
