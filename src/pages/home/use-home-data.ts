import { useQuery } from '@tanstack/react-query'
import { currentPeriod } from '../../features/context/current-period'
import { useWorkContext } from '../../features/context/use-work-context'
import { getDashboardSummary } from '../../features/dashboard/api/get-dashboard-summary'
import { summarizeDashboard } from '../../features/dashboard/summarize-dashboard'
import { getAging, getDashboardSeries } from '../../features/reports/api/reports-api'
import { listStatements } from '../../features/statements/api/statements-api'
import type { ListStatementsParams } from '../../features/statements/types/statement.types'
import { listVouchers, type ListVouchersParams } from '../../features/vouchers/api/vouchers-api'
import { queryKeys } from '../../lib/query/query-keys'
import { monthsBack } from '../reports/report-filters'

/** Meses do mini-gráfico do Início. */
export const MINI_CHART_MONTHS = 6

/**
 * O recorte do Início (PP-106 AC1): o período do cabeçalho (ou o mês atual)
 * e a empresa/salas do contexto. Com vínculo único a empresa não vai — o
 * token já recorta, e mandá-la marcaria o resumo como recortado
 * (`structureFiltered`), tirando o repasse sem necessidade. (A central
 * limitada por vínculo recebe `structureFiltered` mesmo sem filtro — PP-758.)
 */
export function useHomeScope() {
  const { period, companyId, unitIds, mode } = useWorkContext()
  const effectivePeriod = period ?? currentPeriod()
  const company = mode === 'fixed' ? undefined : (companyId ?? undefined)
  const salesUnit = unitIds.length > 0 ? unitIds : undefined
  return { period: effectivePeriod, company, salesUnit }
}

export function useHomeSummary(enabled = true) {
  const { period, company, salesUnit } = useHomeScope()
  const query = useQuery({
    queryKey: queryKeys.dashboard.summary(period, { company, salesUnit }),
    queryFn: () => getDashboardSummary({ from: period, to: period, company, salesUnit }),
    enabled,
  })
  const totals = query.data ? summarizeDashboard(query.data.establishments ?? []) : undefined
  return { period, query, totals, structureFiltered: Boolean(query.data?.structureFiltered) }
}

export function useHomeSeries(enabled = true) {
  const { period, company, salesUnit } = useHomeScope()
  const params = { from: monthsBack(period, MINI_CHART_MONTHS), to: period, company, salesUnit }
  return useQuery({
    queryKey: queryKeys.dashboard.series(params),
    queryFn: () => getDashboardSeries(params),
    enabled,
  })
}

export function useHomeAging() {
  return useQuery({
    queryKey: queryKeys.reports.detail('aging', {}),
    queryFn: () => getAging(),
  })
}

/** Extratos do Início: a empresa do contexto (a rota não aceita sala). */
export function useHomeStatements(params: ListStatementsParams) {
  const { company } = useHomeScope()
  const full = { ...params, company }
  return useQuery({
    queryKey: queryKeys.statements.list(full),
    queryFn: () => listStatements(full),
    staleTime: 60_000,
  })
}

/** Vouchers do Início: empresa e salas do contexto. */
export function useHomeVouchers(params: ListVouchersParams) {
  const { company, salesUnit } = useHomeScope()
  const full = { ...params, company, salesUnit }
  return useQuery({
    queryKey: queryKeys.vouchers.list(full as Record<string, unknown>),
    queryFn: () => listVouchers(full),
  })
}
