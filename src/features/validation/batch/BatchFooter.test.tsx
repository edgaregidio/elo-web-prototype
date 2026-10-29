import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BatchFooter } from './BatchFooter'
import { summarizeBatch, type BatchItem } from './batch-queue-store'

const item = (n: number, cents: number, courtesy = false): BatchItem => ({
  id: `v${n}`,
  idempotencyKey: `k${n}`,
  scan: { method: 'QR', qr_payload: `qr${n}` },
  addedAt: '2026-10-28T10:00:00.000Z',
  status: 'queued',
  voucher: { id: `v${n}`, valueSnapshotCents: cents, quantitativeReference: courtesy } as never,
})

describe('summarizeBatch', () => {
  it('soma em centavos inteiros: 1999 + 1 = R$ 20,00', () => {
    expect(summarizeBatch([item(1, 1999), item(2, 1)], true)).toEqual({
      count: 2,
      courtesyCount: 0,
      totalCents: 2000,
    })
  })

  it('cortesia conta e não soma', () => {
    expect(summarizeBatch([item(1, 1000), item(2, 5000, true)], true)).toEqual({
      count: 2,
      courtesyCount: 1,
      totalCents: 1000,
    })
  })

  it('sem a permissão o total não é calculado', () => {
    expect(summarizeBatch([item(1, 1000)], false).totalCents).toBeNull()
  })
})

describe('BatchFooter', () => {
  it('mostra contagem, cortesias e total quando há permissão', () => {
    const summary = summarizeBatch([item(1, 1999), item(2, 1), item(3, 0, true)], true)
    render(<BatchFooter summary={summary} onConfirm={vi.fn()} onClear={vi.fn()} />)
    expect(screen.getByText(/3 vouchers/)).toBeInTheDocument()
    expect(screen.getByText(/1 cortesia\b/)).toBeInTheDocument()
    expect(screen.getByText(/Total R\$\s*20,00/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar 3 entregas' })).toBeEnabled()
  })

  it('sem a permissão só a contagem aparece', () => {
    render(
      <BatchFooter
        summary={summarizeBatch([item(1, 1999)], false)}
        onConfirm={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText(/1 voucher\b/)).toBeInTheDocument()
    expect(screen.queryByText(/Total/)).not.toBeInTheDocument()
    expect(screen.queryByText(/19,99/)).not.toBeInTheDocument()
  })

  it('fila vazia desabilita confirmar e limpar', () => {
    render(<BatchFooter summary={summarizeBatch([], true)} onConfirm={vi.fn()} onClear={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Confirmar 0 entregas' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Limpar fila' })).toBeDisabled()
  })

  it('Limpar fila chama onClear', () => {
    const onClear = vi.fn()
    render(<BatchFooter summary={summarizeBatch([item(1, 100)], true)} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: 'Limpar fila' }))
    expect(onClear).toHaveBeenCalled()
  })
})
