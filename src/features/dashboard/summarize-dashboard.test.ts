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
      establishmentCount: { listed: 0, inactive: 0 },
      issuedCount: 0,
      consumedCount: 0,
      expiredCount: 0,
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
      establishmentCount: { listed: 2, inactive: 1 },
      issuedCount: 8,
      consumedCount: 4,
      expiredCount: 1,
      usageRate: 50,
      totalDueCents: 2000,
    })
  })

  it('a taxa de uso desconta as emissões quantitativas do denominador, como a API (review da PR #140)', () => {
    const totals = summarizeDashboard([
      row({ issuedCount: 100, quantitativeIssuedCount: 40, consumedCount: 60 }),
    ])
    expect(totals.issuedCount).toBe(100)
    expect(totals.usageRate).toBe(100)
  })

  it('só emissões quantitativas: taxa indefinida, nunca divisão por zero', () => {
    const totals = summarizeDashboard([
      row({ issuedCount: 5, quantitativeIssuedCount: 5, consumedCount: 0 }),
    ])
    expect(totals.usageRate).toBeNull()
  })

  it('API anterior ao PP-94 (sem quantitativeIssuedCount): a base é o total, como antes', () => {
    const totals = summarizeDashboard([row({ issuedCount: 10, consumedCount: 5 })])
    expect(totals.usageRate).toBe(50)
  })
})
