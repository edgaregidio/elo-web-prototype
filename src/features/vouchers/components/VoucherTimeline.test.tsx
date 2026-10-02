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
            },
          ],
        }}
      />,
    )
    expect(screen.getByText('FUTURO')).toBeInTheDocument()
  })
})
