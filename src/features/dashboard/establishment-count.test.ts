import { describe, expect, it } from 'vitest'
import { countEstablishments, inactiveNote } from './establishment-count'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

function entry(name: string, active?: boolean): EstablishmentDashboardSummary {
  return {
    establishment: { id: `id-${name}`, name },
    active: active as boolean,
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
  it('deve contar todos os listados, inativos inclusive, e separar os inativos', () => {
    expect(countEstablishments([entry('A', true), entry('B', false), entry('C', true)])).toEqual({
      listed: 3,
      inactive: 1,
    })
  })

  it('não deve tratar como inativo um item sem o campo active', () => {
    expect(countEstablishments([entry('Sem campo')])).toEqual({ listed: 1, inactive: 0 })
  })

  it('deve responder zero para uma lista vazia', () => {
    expect(countEstablishments([])).toEqual({ listed: 0, inactive: 0 })
  })
})

describe('inactiveNote', () => {
  it('deve omitir a nota quando não há inativos', () => {
    expect(inactiveNote(0)).toBeNull()
  })

  it('deve concordar em número', () => {
    expect(inactiveNote(1)).toBe('1 inativo')
    expect(inactiveNote(3)).toBe('3 inativos')
  })
})
