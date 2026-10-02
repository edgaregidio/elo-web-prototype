import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VoucherTimeline } from './VoucherTimeline'
import type { TimelineKind } from '../types/voucher.types'

describe('VoucherTimeline', () => {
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
