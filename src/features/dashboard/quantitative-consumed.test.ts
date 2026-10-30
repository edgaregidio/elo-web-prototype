import { describe, expect, it } from 'vitest'
import { quantitativeConsumedNote, quantitativeIssuedNote } from './quantitative-consumed'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

function entry(
  consumedCount: number,
  quantitativeConsumedCount?: number,
): EstablishmentDashboardSummary {
  return {
    establishment: { id: 'id', name: 'A' },
    active: true,
    issuedCount: 0,
    consumedCount,
    quantitativeConsumedCount,
    expiredCount: 0,
    usageRate: null,
    exceptionRate: null,
    lastConsumptionAt: null,
    statements: [],
  }
}

describe('quantitativeConsumedNote', () => {
  it('soma os quantitativos dos estabelecimentos: "+ 1 quantitativo"', () => {
    expect(quantitativeConsumedNote([entry(40, 1), entry(10, 0)])).toBe('+ 1 quantitativo')
  })

  it('no plural quando há mais de um', () => {
    expect(quantitativeConsumedNote([entry(40, 2), entry(10, 1)])).toBe('+ 3 quantitativos')
  })

  it('Q = 0: sem nota', () => {
    expect(quantitativeConsumedNote([entry(40, 0)])).toBeNull()
  })

  it('campo ausente (API anterior ao PP-94) vale zero: sem nota', () => {
    expect(quantitativeConsumedNote([entry(40)])).toBeNull()
    expect(quantitativeConsumedNote([])).toBeNull()
  })
})

describe('quantitativeIssuedNote (decisão do dono, 30/10)', () => {
  it('soma quantitativeIssuedCount: "+ 3 quantitativos"', () => {
    expect(
      quantitativeIssuedNote([
        { ...entry(0), issuedCount: 5, quantitativeIssuedCount: 2 },
        { ...entry(0), issuedCount: 5, quantitativeIssuedCount: 1 },
      ]),
    ).toBe('+ 3 quantitativos')
  })

  it('zero ou campo ausente: null', () => {
    expect(
      quantitativeIssuedNote([entry(0), { ...entry(0), quantitativeIssuedCount: 0 }]),
    ).toBeNull()
  })
})

describe('quantitativeIssuedNote: limite por estabelecimento (review da PR #140)', () => {
  it('Q maior que o issuedCount conta só até o issuedCount', () => {
    expect(
      quantitativeIssuedNote([{ ...entry(0), issuedCount: 3, quantitativeIssuedCount: 5 }]),
    ).toBe('+ 3 quantitativos')
  })
})
