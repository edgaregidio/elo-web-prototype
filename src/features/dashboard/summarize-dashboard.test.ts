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
      financialIssuedCount: 0,
      quantitativeIssuedCount: 0,
      consumedCount: 0,
      expiredCount: 0,
      quantitativeConsumedCount: 0,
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
      financialIssuedCount: 8,
      quantitativeIssuedCount: 0,
      consumedCount: 4,
      expiredCount: 1,
      quantitativeConsumedCount: 0,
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

  it('financialIssuedCount = issuedCount menos as emissões quantitativas (card Emitidos, 30/10)', () => {
    const totals = summarizeDashboard([
      row({ issuedCount: 100, quantitativeIssuedCount: 40 }),
      row({ issuedCount: 10 }),
    ])
    expect(totals.issuedCount).toBe(110)
    expect(totals.financialIssuedCount).toBe(70)
  })

  it('contadores incoerentes (Q > emitidos) não viram número negativo no card', () => {
    const totals = summarizeDashboard([row({ issuedCount: 3, quantitativeIssuedCount: 5 })])
    expect(totals.financialIssuedCount).toBe(0)
    expect(totals.usageRate).toBeNull()
  })

  it('Q acima do issuedCount de um estabelecimento é limitado a ele: card + nota = issuedCount e a taxa não estoura', () => {
    const totals = summarizeDashboard([
      row({ issuedCount: 0, quantitativeIssuedCount: 9, consumedCount: 0 }),
      row({ issuedCount: 10, consumedCount: 10 }),
    ])
    expect(totals.financialIssuedCount).toBe(10)
    expect(totals.quantitativeIssuedCount).toBe(0)
    expect(totals.usageRate).toBe(100)
  })

  it('com dado coerente, financeiro + quantitativo = issuedCount', () => {
    const totals = summarizeDashboard([
      row({ issuedCount: 3, quantitativeIssuedCount: 2, consumedCount: 1 }),
      row({ issuedCount: 10, consumedCount: 5 }),
    ])
    expect(totals.financialIssuedCount + totals.quantitativeIssuedCount).toBe(13)
    expect(totals.financialIssuedCount).toBe(11)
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

  // PP-829: a API omite `totalDueCents` sem acesso ao extrato detalhado (PP-773).
  describe('repasse ausente (PP-829)', () => {
    it('extrato sem o campo: repasse null, nunca zero', () => {
      expect(
        summarizeDashboard([row({ statements: [{ period: '2026-09', status: 'OPEN' }] })])
          .totalDueCents,
      ).toBeNull()
    })

    it('um extrato sem valor no meio de outros com valor: null, nunca total parcial', () => {
      expect(
        summarizeDashboard([
          row({ statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: 1500 }] }),
          row({ statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: null }] }),
          row({ statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: 700 }] }),
        ]).totalDueCents,
      ).toBeNull()
    })

    it('leitura ao vivo (`null` em todo extrato): null', () => {
      expect(
        summarizeDashboard([
          row({ statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: null }] }),
        ]).totalDueCents,
      ).toBeNull()
    })

    it('API anterior (campo presente): soma como antes', () => {
      expect(
        summarizeDashboard([
          row({ statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: 1500 }] }),
          row({ statements: [{ period: '2026-09', status: 'PAID', totalDueCents: 0 }] }),
        ]).totalDueCents,
      ).toBe(1500)
    })
  })
})
