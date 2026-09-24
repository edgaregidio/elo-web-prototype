import { describe, expect, it } from 'vitest'
import { recentBillings } from './recent-billings'
import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

function partner(
  name: string,
  lastConsumptionAt: string | null,
  dueCents: number[] = [],
  active = true,
): EstablishmentDashboardSummary {
  return {
    establishment: { id: `id-${name}`, name },
    active,
    issuedCount: 0,
    consumedCount: 0,
    expiredCount: 0,
    usageRate: null,
    exceptionRate: null,
    lastConsumptionAt,
    statements: dueCents.map((totalDueCents, i) => ({
      period: `2026-0${i + 1}`,
      status: 'OPEN',
      totalDueCents,
    })),
  }
}

const names = (rows: ReturnType<typeof recentBillings>) => rows.map((r) => r.name)

describe('recentBillings', () => {
  it('deve ordenar do faturamento mais recente para o mais antigo', () => {
    const rows = recentBillings([
      partner('Antiga', '2026-06-01T10:00:00.000Z'),
      partner('Recente', '2026-08-27T18:00:00.000Z'),
      partner('Media', '2026-07-15T09:00:00.000Z'),
    ])

    expect(names(rows)).toEqual(['Recente', 'Media', 'Antiga'])
  })

  it('deve descartar parceiro sem nenhum faturamento no período', () => {
    const rows = recentBillings([
      partner('Faturou', '2026-08-01T10:00:00.000Z'),
      partner('Nao faturou', null),
    ])

    expect(names(rows)).toEqual(['Faturou'])
  })

  it('deve manter no máximo cinco parceiros', () => {
    const rows = recentBillings(
      Array.from({ length: 9 }, (_, i) => partner(`P${i}`, `2026-08-0${i + 1}T10:00:00.000Z`)),
    )

    expect(rows).toHaveLength(5)
    expect(names(rows)).toEqual(['P8', 'P7', 'P6', 'P5', 'P4'])
  })

  it('deve somar o repasse devido de todos os statements do parceiro', () => {
    const rows = recentBillings([partner('Padaria', '2026-08-01T10:00:00.000Z', [1000, 2500, 300])])

    expect(rows[0].totalDueCents).toBe(3800)
  })

  it('deve desempatar por nome quando as datas forem iguais', () => {
    const rows = recentBillings([
      partner('Zebra', '2026-08-01T10:00:00.000Z'),
      partner('Abelha', '2026-08-01T10:00:00.000Z'),
    ])

    expect(names(rows)).toEqual(['Abelha', 'Zebra'])
  })

  it('deve manter o parceiro inativo com faturamento no período, marcado como inativo', () => {
    const rows = recentBillings([
      partner('Ativo', '2026-08-01T10:00:00.000Z'),
      partner('Fechou', '2026-08-02T10:00:00.000Z', [900], false),
    ])

    expect(rows.map((r) => [r.name, r.active])).toEqual([
      ['Fechou', false],
      ['Ativo', true],
    ])
  })

  it('não deve marcar como inativo um item sem o campo active', () => {
    const legacy = partner('Sem campo', '2026-08-01T10:00:00.000Z')
    delete (legacy as Partial<EstablishmentDashboardSummary>).active

    expect(recentBillings([legacy])[0].active).toBe(true)
  })
})
