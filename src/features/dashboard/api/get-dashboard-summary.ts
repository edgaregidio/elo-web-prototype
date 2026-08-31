import { apiRequest } from '../../../lib/api/api-client'
import type {
  DashboardSummaryParams,
  DashboardSummaryResponse,
} from '../types/dashboard-summary.types'

export function getDashboardSummary(
  params: DashboardSummaryParams = {},
): Promise<DashboardSummaryResponse> {
  const searchParams = new URLSearchParams()
  if (params.from) searchParams.set('from', params.from)
  if (params.to) searchParams.set('to', params.to)

  const query = searchParams.toString()
  return apiRequest<DashboardSummaryResponse>(`/dashboard/summary${query ? `?${query}` : ''}`, {
    op: 'dashboard.summary',
  })
}
