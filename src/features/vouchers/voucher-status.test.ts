import { describe, expect, it } from 'vitest'
import { VOUCHER_STATUS_BADGE, isConsumedStatus, isRenderableStatus } from './voucher-status'

describe('VOUCHER_STATUS_BADGE', () => {
  it('distingue cancelado de bloqueado e reserva de consumo (PP-219)', () => {
    expect(VOUCHER_STATUS_BADGE.CANCELLED.label).toBe('Cancelado')
    expect(VOUCHER_STATUS_BADGE.BLOCKED.label).toBe('Bloqueado')
    expect(VOUCHER_STATUS_BADGE.VALIDATED.label).toBe('Reservado')
    expect(VOUCHER_STATUS_BADGE.CONSUMED.label).toBe('Consumido')
  })
  it('cobre todos os sete status', () => {
    expect(Object.keys(VOUCHER_STATUS_BADGE).sort()).toEqual([
      'AVAILABLE',
      'BLOCKED',
      'CANCELLED',
      'CONSUMED',
      'EXPIRED',
      'ISSUED',
      'VALIDATED',
    ])
  })
})

describe('isConsumedStatus', () => {
  it('só CONSUMED conta como utilizado — reserva não é consumo', () => {
    expect(isConsumedStatus('CONSUMED')).toBe(true)
    expect(isConsumedStatus('VALIDATED')).toBe(false)
  })
})

describe('isRenderableStatus', () => {
  it('PDF e e-mail só para emitido/disponível', () => {
    expect(isRenderableStatus('ISSUED')).toBe(true)
    expect(isRenderableStatus('AVAILABLE')).toBe(true)
    for (const s of ['VALIDATED', 'CONSUMED', 'EXPIRED', 'CANCELLED', 'BLOCKED'] as const) {
      expect(isRenderableStatus(s)).toBe(false)
    }
  })
})
