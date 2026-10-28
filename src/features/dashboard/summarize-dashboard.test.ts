import { describe, expect, it } from 'vitest'
import { summarizeDashboard } from './summarize-dashboard'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

function row(
  overrides: Partial<EstablishmentDashboardSummary> = {},
): EstablishmentDashboardSummary {
  return {
    establishment: { id: 'e1', name: 'Bar' },
    active: true,
    issuedCount: 0,
    consumedCount: 0,
    expiredCount: 0,
    usageRate: null,
    exceptionRate: null,
    lastConsumptionAt: null,
    statements: [],
    ...overrides,
  }
}

describe('summarizeDashboard', () => {
  it('sem estabelecimentos: tudo zero e taxa de uso indefinida', () => {
    expect(summarizeDashboard([])).toEqual({
      establishmentCount: { listed: 0, active: 0, inactive: 0 },
      issuedCount: 0,
      consumedCount: 0,
      expiredCount: 0,
      quantitativeConsumedCount: 0,
      quantitativeIssuedCount: 0,
      usageRate: null,
      totalDueCents: 0,
    })
  })

  it('soma contagens, repasse de todos os extratos e conta inativos à parte', () => {
    const totals = summarizeDashboard([
      row({
        issuedCount: 6,
        consumedCount: 3,
        expiredCount: 1,
        statements: [
          { period: '2026-09', status: 'OPEN', totalDueCents: 1500 },
          { period: '2026-08', status: 'PAID', totalDueCents: 0 },
        ],
      }),
      row({
        establishment: { id: 'e2', name: 'Restaurante' },
        active: false,
        issuedCount: 2,
        consumedCount: 1,
        statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: 500 }],
      }),
    ])

    expect(totals).toEqual({
      establishmentCount: { listed: 2, active: 1, inactive: 1 },
      issuedCount: 8,
      consumedCount: 4,
      expiredCount: 1,
      quantitativeConsumedCount: 0,
      quantitativeIssuedCount: 0,
      usageRate: 50,
      totalDueCents: 2000,
    })
  })
  // D-T16-11: a mesma conta da API por parceiro (DashboardService.summarizeOne):
  // consumidos financeiros sobre os emitidos financeiros — o quantitativo
  // emitido sai do denominador, porque o consumido quantitativo já não conta.
  it('taxa de uso desconta os emitidos quantitativos do denominador', () => {
    const totals = summarizeDashboard([
      row({
        issuedCount: 10,
        consumedCount: 4,
        quantitativeIssuedCount: 2,
        quantitativeConsumedCount: 1,
      }),
    ])
    expect(totals.usageRate).toBe(50)
    expect(totals.quantitativeConsumedCount).toBe(1)
    expect(totals.quantitativeIssuedCount).toBe(2)
  })

  it('só quantitativos emitidos: taxa indefinida, não divisão por zero', () => {
    expect(
      summarizeDashboard([row({ issuedCount: 2, quantitativeIssuedCount: 2 })]).usageRate,
    ).toBeNull()
  })
})
