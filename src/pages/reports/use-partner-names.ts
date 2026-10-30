import { useQuery } from '@tanstack/react-query'
import { getDashboardSummary } from '../../features/dashboard/api/get-dashboard-summary'
import type { ReportScopeParams } from '../../features/reports/types/reports.types'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * id → nome dos parceiros de um recorte, lido do `GET /dashboard/summary` do
 * mesmo intervalo (a mesma flag das rotas de relatório, `canViewMonthlyHistory`
 * — `GET /establishments` exigiria outra e daria 403, AC5). O summary lista
 * todo parceiro ativo do escopo e os inativos com extrato no intervalo.
 */
export function usePartnerNames(scope: ReportScopeParams, enabled = true) {
  const params = {
    from: scope.from,
    to: scope.to,
    company: scope.company,
    salesUnit: scope.salesUnit,
  }
  return useQuery({
    queryKey: queryKeys.dashboard.summaryRange(params),
    queryFn: () => getDashboardSummary(params),
    enabled,
    select: (data) =>
      new Map((data?.establishments ?? []).map((e) => [e.establishment.id, e.establishment.name])),
  })
}

export function unknownName(kind: 'parceiro' | 'sala' | 'empresa', id: string): string {
  const label = { parceiro: 'Parceiro', sala: 'Sala', empresa: 'Empresa' }[kind]
  return `${label} não identificad${kind === 'parceiro' ? 'o' : 'a'} (${id.slice(0, 8)})`
}
