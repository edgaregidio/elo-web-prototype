import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BatchResult } from './BatchResult'
import type { BatchItem } from './batch-queue-store'
import type { ValidationOutcome } from '../types/validation.types'

const done = (n: number, outcome: ValidationOutcome, extra: object = {}): BatchItem => ({
  id: `v${n}`,
  idempotencyKey: `k${n}`,
  scan: { method: 'QR', qr_payload: `qr${n}` },
  addedAt: '2026-10-28T10:00:00.000Z',
  status: 'done',
  voucher: {
    id: `v${n}`,
    benefit: { id: 'b', name: `Brinde ${n}` },
    valueSnapshotCents: 1000,
  } as never,
  result: {
    idempotency_key: `k${n}`,
    validation_event_id: `e${n}`,
    outcome,
    replayed: false,
    ...extra,
  },
})

describe('BatchResult', () => {
  const mixed = [
    done(1, 'SUCCESS'),
    done(2, 'SUCCESS'),
    done(3, 'ALREADY_CONSUMED'),
    done(4, 'SUCCESS'),
    done(5, 'EXPIRED'),
  ]

  it('3 SUCCESS + 1 ALREADY_CONSUMED + 1 EXPIRED caem nos grupos certos, com contagem e motivo', () => {
    render(
      <BatchResult items={mixed} pendingCount={0} onRetryPending={vi.fn()} onConclude={vi.fn()} />,
    )
    expect(screen.getByRole('heading', { name: 'Validados (3)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recusados (2)' })).toBeInTheDocument()
    const refused = screen.getByRole('heading', { name: 'Recusados (2)' })
      .parentElement as HTMLElement
    expect(within(refused).getByText('Brinde 3')).toBeInTheDocument()
    expect(within(refused).getByText('Já utilizado')).toBeInTheDocument()
    expect(within(refused).getByText('Brinde expirado')).toBeInTheDocument()
    expect(within(refused).getByText(/ultrapassou a data de validade/)).toBeInTheDocument()
    const validated = screen.getByRole('heading', { name: 'Validados (3)' })
      .parentElement as HTMLElement
    expect(within(validated).getAllByRole('listitem')).toHaveLength(3)
  })

  it('replayed:true cai em Validados', () => {
    render(
      <BatchResult
        items={[done(1, 'SUCCESS', { replayed: true })]}
        pendingCount={0}
        onRetryPending={vi.fn()}
        onConclude={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Validados (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recusados (0)' })).toBeInTheDocument()
  })

  it('o reenvio só aparece com pendentes; recusas não têm botão de reenvio', () => {
    const { rerender } = render(
      <BatchResult items={mixed} pendingCount={0} onRetryPending={vi.fn()} onConclude={vi.fn()} />,
    )
    expect(screen.queryByRole('button', { name: /Tentar novamente/ })).not.toBeInTheDocument()
    const retry = vi.fn()
    rerender(
      <BatchResult items={mixed} pendingCount={2} onRetryPending={retry} onConclude={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente os pendentes' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('Concluir chama onConclude; sem nada a mostrar não renderiza', () => {
    const onConclude = vi.fn()
    const { rerender, container } = render(
      <BatchResult
        items={mixed}
        pendingCount={0}
        onRetryPending={vi.fn()}
        onConclude={onConclude}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(onConclude).toHaveBeenCalled()
    rerender(
      <BatchResult items={[]} pendingCount={0} onRetryPending={vi.fn()} onConclude={onConclude} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
