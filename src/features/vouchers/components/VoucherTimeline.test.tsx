import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VoucherTimeline } from './VoucherTimeline'
import type { TimelineKind } from '../types/voucher.types'

const BASE = {
  occurredAt: '2026-10-01T10:00:00.000Z',
  recordedAt: null,
  establishmentId: null,
  offline: null,
  outcome: null,
  reason: null,
  details: null,
  superseded: false,
}

describe('VoucherTimeline', () => {
  it('método com rótulo legível e ator sem nome sem UUID cru', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            { ...BASE, kind: 'CONSUMED', actor: { id: 'uuid-123', name: null }, method: 'QR' },
          ],
        }}
      />,
    )
    expect(screen.getByText(/QR Code/)).toBeInTheDocument()
    const who = screen.getByText(/Usuário não identificado/)
    expect(who).toHaveAttribute('title', 'uuid-123')
    expect(screen.queryByText(/uuid-123/)).toBeNull()
  })

  it('kind desconhecido não derruba a lista', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            {
              kind: 'FUTURO' as TimelineKind,
              occurredAt: '2026-10-01T10:00:00.000Z',
              recordedAt: null,
              actor: null,
              establishmentId: null,
              method: null,
              offline: null,
              outcome: null,
              reason: null,
              details: null,
              superseded: false,
            },
          ],
        }}
      />,
    )
    expect(screen.getByText('FUTURO')).toBeInTheDocument()
  })

  it('CONSUMED substituído tem rótulo e explicação em texto, distinto do vigente', () => {
    render(
      <VoucherTimeline
        timeline={{
          truncated: false,
          items: [
            { ...BASE, kind: 'CONSUMED', actor: { id: 'a', name: 'Davi' }, method: 'QR' },
            {
              ...BASE,
              kind: 'CONSUMED',
              occurredAt: '2026-10-01T10:05:00.000Z',
              actor: { id: 'b', name: 'Carla' },
              method: 'CODE',
              superseded: true,
            },
          ],
        }}
      />,
    )
    const [vigente, substituido] = screen.getAllByRole('listitem')
    expect(vigente.textContent).toContain('Consumido')
    expect(vigente.textContent).not.toMatch(/substituído|não é o consumo vigente/i)
    expect(vigente).not.toHaveAttribute('data-superseded')
    expect(substituido.textContent).toContain('Consumo substituído')
    expect(substituido.textContent).toMatch(/não é o consumo vigente/i)
    expect(substituido).toHaveAttribute('data-superseded', 'true')
  })
})
