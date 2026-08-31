import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { getDashboardSummary } from './get-dashboard-summary'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

describe('getDashboardSummary', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
  })

  it('deve enviar o intervalo selecionado na query string', () => {
    void getDashboardSummary({ from: '2026-06', to: '2026-07' })

    expect(apiRequest).toHaveBeenCalledWith('/dashboard/summary?from=2026-06&to=2026-07', {
      op: 'dashboard.summary',
    })
  })

  it('deve omitir a query string quando não houver intervalo', () => {
    void getDashboardSummary()

    expect(apiRequest).toHaveBeenCalledWith('/dashboard/summary', { op: 'dashboard.summary' })
  })
})
