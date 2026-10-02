import { describe, expect, it } from 'vitest'
import { TIMELINE_KIND_LABELS, describeTimelineItem } from './timeline-labels'
import type { TimelineItem, TimelineKind } from './types/voucher.types'

const base = {
  occurredAt: '2026-10-01T10:00:00.000Z',
  recordedAt: null,
  actor: null,
  establishmentId: null,
  method: null,
  offline: null,
  outcome: null,
  reason: null,
  details: null,
}
const item = (kind: TimelineKind, extra: Partial<TimelineItem> = {}): TimelineItem => ({
  ...base,
  kind,
  ...extra,
})

describe('timeline-labels', () => {
  it('cada tipo tem rótulo', () => {
    const kinds: TimelineKind[] = [
      'ISSUED',
      'READ',
      'RESERVED',
      'CONSUMED',
      'CONSUMPTION_REATTRIBUTED',
      'REVERTED',
      'EXPIRED',
      'CANCELLED',
      'REJECTED',
    ]
    for (const k of kinds) expect(TIMELINE_KIND_LABELS[k]).toBeTruthy()
  })
  it('CANCELLED por estorno no TSE', () => {
    expect(describeTimelineItem(item('CANCELLED', { reason: 'TSE_REVERSED' }))).toBe(
      'Cancelado — estornado no TSE',
    )
  })
  it('REJECTED por expirado', () => {
    expect(describeTimelineItem(item('REJECTED', { outcome: 'EXPIRED' }))).toBe(
      'Recusado — expirado',
    )
  })
  it('sem detalhe usa só o rótulo', () => {
    expect(describeTimelineItem(item('ISSUED'))).toBe('Emitido')
  })
})
