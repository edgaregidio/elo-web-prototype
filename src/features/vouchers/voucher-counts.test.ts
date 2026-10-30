import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { queryKeys } from '../../lib/query/query-keys'
import { invalidateVoucherCounts } from './voucher-counts'

describe('invalidateVoucherCounts', () => {
  it('marca velhas só as consultas que contam vouchers por status ou emissão', async () => {
    const client = new QueryClient()
    const keys = {
      summary: queryKeys.dashboard.summary('2026-10', {}),
      series: queryKeys.dashboard.series({}),
      summaryRange: queryKeys.dashboard.summaryRange({}),
      byBenefit: queryKeys.reports.detail('by-benefit', {}),
      usage: queryKeys.reports.detail('usage', {}),
      aging: queryKeys.reports.detail('aging', {}),
      payouts: queryKeys.reports.detail('payouts', {}),
    }
    for (const key of Object.values(keys)) client.setQueryData(key, { ok: true })

    await invalidateVoucherCounts(client)

    const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated
    expect(stale(keys.summary)).toBe(true)
    expect(stale(keys.series)).toBe(true)
    expect(stale(keys.byBenefit)).toBe(true)
    expect(stale(keys.usage)).toBe(true)
    expect(stale(keys.summaryRange)).toBe(false)
    expect(stale(keys.aging)).toBe(false)
    expect(stale(keys.payouts)).toBe(false)
  })
})
