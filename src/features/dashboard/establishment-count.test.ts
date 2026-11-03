import { describe, expect, it } from 'vitest'
import { countEstablishments, inactiveNote } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

function entry(name: string, active: boolean): EstablishmentDashboardSummary {
  return {
    establishment: { id: `id-${name}`, name },
    active,
    issuedCount: 0,
    consumedCount: 0,
    expiredCount: 0,
    usageRate: null,
    exceptionRate: null,
    lastConsumptionAt: null,
    statements: [],
  }
}

describe('countEstablishments', () => {
  // AC2 do PP-106 (W4): o número principal é o de ATIVOS; os inativos
  // listados (com extrato no período, PP-39) ficam à parte, na nota.
  it('deve contar os ativos e separar os inativos listados', () => {
    expect(countEstablishments([entry('A', true), entry('B', false), entry('C', true)])).toEqual({
      listed: 3,
      active: 2,
      inactive: 1,
    })
  })

  it('deve responder zero para uma lista vazia', () => {
    expect(countEstablishments([])).toEqual({ listed: 0, active: 0, inactive: 0 })
  })
})

describe('inactiveNote', () => {
  it('deve omitir a nota quando não há inativos', () => {
    expect(inactiveNote(0)).toBeNull()
  })

  it('deve concordar em número', () => {
    expect(inactiveNote(1)).toBe('+1 inativo com extrato no período')
    expect(inactiveNote(3)).toBe('+3 inativos com extrato no período')
  })
})
