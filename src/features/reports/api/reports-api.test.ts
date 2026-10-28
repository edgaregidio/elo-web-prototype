import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  getAging,
  getByBenefit,
  getDashboardSeries,
  getPayouts,
  getRanking,
  getUsage,
} from './reports-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

beforeEach(() => {
  vi.mocked(apiRequest).mockReset()
  vi.mocked(apiRequest).mockResolvedValue({ rows: [], totals: {} })
})

describe('reports-api', () => {
  it('series: manda o recorte e repete salesUnit', async () => {
    vi.mocked(apiRequest).mockResolvedValue([])
    await getDashboardSeries({
      from: '2026-05',
      to: '2026-10',
      company: 'c1',
      salesUnit: ['u1', 'u2'],
    })
    expect(apiRequest).toHaveBeenCalledWith(
      '/dashboard/series?from=2026-05&to=2026-10&company=c1&salesUnit=u1&salesUnit=u2',
      { op: 'dashboard.series' },
    )
  })

  it('series: sem parâmetro nenhum, sem query string; corpo vazio vira lista vazia', async () => {
    vi.mocked(apiRequest).mockResolvedValue(undefined)
    await expect(getDashboardSeries({ salesUnit: [], company: '' })).resolves.toEqual([])
    expect(apiRequest).toHaveBeenCalledWith('/dashboard/series', { op: 'dashboard.series' })
  })

  it('usage: só intervalo e agrupamento', async () => {
    await getUsage({ from: '2026-01', to: '2026-03', groupBy: 'salesUnit' })
    expect(apiRequest).toHaveBeenCalledWith(
      '/reports/usage?from=2026-01&to=2026-03&groupBy=salesUnit',
      { op: 'reports.usage' },
    )
  })

  it('payouts: groupBy e parceiro', async () => {
    await getPayouts({ from: '2026-01', to: '2026-02', establishment: 'e1', groupBy: 'company' })
    expect(apiRequest).toHaveBeenCalledWith(
      '/reports/payouts?from=2026-01&to=2026-02&establishment=e1&groupBy=company',
      { op: 'reports.payouts' },
    )
  })

  it('ranking: orderBy e limit', async () => {
    await getRanking({ from: '2026-01', to: '2026-02', orderBy: 'count', limit: 20 })
    expect(apiRequest).toHaveBeenCalledWith(
      '/reports/ranking?from=2026-01&to=2026-02&orderBy=count&limit=20',
      { op: 'reports.ranking' },
    )
  })

  it('by-benefit: recorte comum', async () => {
    await getByBenefit({ from: '2026-01', to: '2026-02', salesUnit: ['u1'] })
    expect(apiRequest).toHaveBeenCalledWith(
      '/reports/by-benefit?from=2026-01&to=2026-02&salesUnit=u1',
      { op: 'reports.byBenefit' },
    )
  })

  it('aging: só o parceiro', async () => {
    await getAging()
    expect(apiRequest).toHaveBeenLastCalledWith('/reports/aging', { op: 'reports.aging' })
    await getAging({ establishment: 'e1' })
    expect(apiRequest).toHaveBeenLastCalledWith('/reports/aging?establishment=e1', {
      op: 'reports.aging',
    })
  })
})
