import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { TicketRow } from './TicketRow'
import type { Voucher } from '../../vouchers/types/voucher.types'

const voucher = (extra: Partial<Voucher> = {}): Voucher =>
  ({
    id: 'v1',
    status: 'CONSUMED',
    benefit: { id: 'b', name: 'Jantar de casal' },
    beneficiary: { id: 'c', name: 'Ana e Bruno' },
    valueSnapshotCents: 12345,
    issuedAt: '2026-10-01T09:00:00.000Z',
    expiresAt: '2026-12-31T12:00:00.000Z',
    consumedAt: '2026-10-28T15:07:00.000Z',
    ...extra,
  }) as Voucher

function renderRow(v: Voucher) {
  return render(
    <MemoryRouter>
      <ul>
        <TicketRow voucher={v} />
      </ul>
    </MemoryRouter>,
  )
}

describe('TicketRow', () => {
  it('mostra a hora de CONSUMO (não a de emissão), casal, benefício e valor, e leva ao detalhe', () => {
    renderRow(voucher())
    expect(screen.getByText('12:07')).toBeInTheDocument()
    expect(screen.queryByText('06:00')).not.toBeInTheDocument()
    expect(screen.getByText(/Ana e Bruno/)).toBeInTheDocument()
    expect(screen.getByText('Jantar de casal')).toBeInTheDocument()
    expect(screen.getByText(/R\$\s*123,45/)).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/parceiro/vouchers/v1')
  })

  it('voucher quantitativo mostra "Cortesia"', () => {
    renderRow(voucher({ valueSnapshotCents: 0, quantitativeReference: true }))
    expect(screen.getByText('Cortesia')).toBeInTheDocument()
  })

  it('o código só aparece quando a API o envia', () => {
    const { unmount } = renderRow(voucher())
    expect(screen.queryByText(/K7M2QX/)).not.toBeInTheDocument()
    unmount()
    renderRow(voucher({ code: 'K7M2QX' }))
    expect(screen.getByText(/K7M2QX/)).toBeInTheDocument()
  })
})
