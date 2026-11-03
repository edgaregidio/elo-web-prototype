import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { getDashboardSummary } from './get-dashboard-summary'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

describe('getDashboardSummary', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
    vi.mocked(apiRequest).mockResolvedValue({
      range: { from: '2026-06', to: '2026-06' },
      establishments: [],
    })
  })

  it('deve enviar o intervalo selecionado na query string', async () => {
    await getDashboardSummary({ from: '2026-06', to: '2026-07' })

    expect(apiRequest).toHaveBeenCalledWith('/dashboard/summary?from=2026-06&to=2026-07', {
      op: 'dashboard.summary',
    })
  })

  it('deve enviar empresa, salas (repetidas) e parceiro do recorte', async () => {
    await getDashboardSummary({
      from: '2026-06',
      to: '2026-06',
      company: 'c1',
      salesUnit: ['u1', 'u2'],
      establishment: 'e1',
    })

    expect(apiRequest).toHaveBeenCalledWith(
      '/dashboard/summary?from=2026-06&to=2026-06&establishment=e1&company=c1&salesUnit=u1&salesUnit=u2',
      { op: 'dashboard.summary' },
    )
  })

  it('deve omitir a query string quando não houver intervalo', async () => {
    await getDashboardSummary()

    expect(apiRequest).toHaveBeenCalledWith('/dashboard/summary', { op: 'dashboard.summary' })
  })

  it('deve tratar como ativo um item sem o campo active (API anterior ao PP-39)', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      range: { from: '2026-06', to: '2026-06' },
      establishments: [
        { establishment: { id: 'a', name: 'Sem campo' }, statements: [] },
        { establishment: { id: 'b', name: 'Inativo' }, active: false, statements: [] },
      ],
    })

    const summary = await getDashboardSummary()

    expect(summary.establishments.map((e) => e.active)).toEqual([true, false])
  })

  it('deve preservar o resto da resposta ao normalizar', async () => {
    // Sem `active`, para o item passar de fato pela normalização.
    const entry = {
      establishment: { id: 'a', name: 'Sem campo', city: 'Goiânia' },
      issuedCount: 4,
      consumedCount: 3,
      expiredCount: 1,
      usageRate: 0.75,
      exceptionRate: null,
      lastConsumptionAt: '2026-06-20T12:00:00.000Z',
      statements: [{ period: '2026-06', status: 'OPEN', totalDueCents: 1500 }],
    }
    const body = { range: { from: '2026-06', to: '2026-06' }, establishments: [entry] }
    vi.mocked(apiRequest).mockResolvedValue(body)

    await expect(getDashboardSummary()).resolves.toEqual({
      ...body,
      establishments: [{ ...entry, active: true }],
    })
  })

  it('deve devolver como veio um corpo sem a lista de estabelecimentos', async () => {
    vi.mocked(apiRequest).mockResolvedValue(undefined)

    await expect(getDashboardSummary()).resolves.toBeUndefined()
  })

  it('deve devolver como veio um objeto sem a lista de estabelecimentos', async () => {
    const body = { range: { from: '2026-06', to: '2026-06' } }
    vi.mocked(apiRequest).mockResolvedValue(body)

    await expect(getDashboardSummary()).resolves.toBe(body)
  })
})
