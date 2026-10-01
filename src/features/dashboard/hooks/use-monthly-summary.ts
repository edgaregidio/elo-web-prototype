import { useQuery } from '@tanstack/react-query'
import { currentPeriod } from '../../context/current-period'
import { useWorkContext } from '../../context/use-work-context'
import { queryKeys } from '../../../lib/query/query-keys'
import { getDashboardSummary } from '../api/get-dashboard-summary'

/**
 * O resumo do mês do contexto de trabalho (PP-98): o `?periodo=` do
 * cabeçalho, ou o mês atual quando nenhum foi escolhido. O backend
 * (`DashboardQueryDto`) só aceita `YYYY-MM`, um mês inteiro por vez — `from`
 * e `to` são o mesmo mês. Usado pelo Dashboard e pelo resumo do Início.
 */
export function useMonthlySummary() {
  const { period } = useWorkContext()
  const effectivePeriod = period ?? currentPeriod()
  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboard.summary(effectivePeriod, effectivePeriod),
    queryFn: () => getDashboardSummary({ from: effectivePeriod, to: effectivePeriod }),
  })
  return { effectivePeriod, summaryQuery }
}
