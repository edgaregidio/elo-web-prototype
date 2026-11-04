import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { listStatements } from './statements-api'

vi.mock('../../../lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn() }
})

describe('listStatements (PP-540)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('envia período, status, sort, withTotals e paginação, e devolve o bloco totals', async () => {
    const totals = { consumedCount: 3, sumCents: 900, issuedCount: 4, expiredCount: 1 }
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 20, totals })
    const result = await listStatements({
      periodFrom: '2026-01',
      periodTo: '2026-07',
      status: 'PAID',
      sort: '-period',
      withTotals: true,
      limit: 10,
      offset: 20,
    })
    const url = vi.mocked(apiRequest).mock.calls[0][0] as string
    const qs = new URLSearchParams(url.split('?')[1])
    expect(url.startsWith('/statements?')).toBe(true)
    expect(Object.fromEntries(qs)).toEqual({
      periodFrom: '2026-01',
      periodTo: '2026-07',
      status: 'PAID',
      sort: '-period',
      withTotals: 'true',
      limit: '10',
      offset: '20',
    })
    expect(result.totals).toEqual(totals)
  })

  it('sem sort/withTotals não envia nenhum dos dois', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    await listStatements({ limit: 10 })
    const url = vi.mocked(apiRequest).mock.calls[0][0] as string
    expect(url).not.toContain('sort')
    expect(url).not.toContain('withTotals')
  })
})
