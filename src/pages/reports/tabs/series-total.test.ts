import { describe, expect, it } from 'vitest'
import type { DashboardSeriesPoint } from '../../../features/reports/types/reports.types'
import { summarizeSeriesRows } from './series-total'

function point(overrides: Partial<DashboardSeriesPoint> = {}): DashboardSeriesPoint {
  return {
    period: '2026-07',
    issued: 1,
    consumed: 1,
    expired: 0,
    cancelled: 0,
    quantitativeCount: 0,
    ...overrides,
  }
}

describe('summarizeSeriesRows', () => {
  it('soma o valor consumido quando os meses o trazem', () => {
    const total = summarizeSeriesRows([
      point({ consumedValueCents: 4000 }),
      point({ period: '2026-08', consumedValueCents: 8000 }),
    ])
    expect(total.consumedValueCents).toBe(12000)
    expect(total.issued).toBe(2)
  })

  it('leitura ao vivo (`null` em todo mês): sem valor no Total', () => {
    expect(summarizeSeriesRows([point({ consumedValueCents: null })]).consumedValueCents).toBeNull()
  })

  // PP-829: antes, `undefined !== null` fazia o Total virar 0 (R$ 0,00).
  it('campo ausente (sem acesso ao extrato detalhado, PP-773): sem valor, nunca zero', () => {
    expect(
      summarizeSeriesRows([point(), point({ period: '2026-08' })]).consumedValueCents,
    ).toBeNull()
  })

  it('um mês com valor e outro sem: sem valor no Total, nunca soma parcial', () => {
    expect(
      summarizeSeriesRows([
        point({ consumedValueCents: 4000 }),
        point({ period: '2026-08', consumedValueCents: null }),
      ]).consumedValueCents,
    ).toBeNull()
  })
})
