import { useQuery } from '@tanstack/react-query'
import { listStatements } from '../../statements/api/statements-api'
import { listVouchers } from '../../vouchers/api/vouchers-api'
import { getDashboardSummary } from '../../dashboard/api/get-dashboard-summary'
import { queryKeys } from '../../../lib/query/query-keys'
import { useWorkContext } from '../../context/use-work-context'
import { currentPeriod } from '../../context/current-period'
import { usePermission } from '../../auth/hooks/use-permission'
import { fetchAllStatements } from '../fetch-all-statements'
import {
  agingBuckets,
  buildPendencies,
  sumPendingPaymentCents,
  sumRepasseCents,
} from '../partner-kpis'
import type { StatementStatus } from '../../statements/types/statement.types'

/** Extratos ainda não pagos, base do aging (a idade conta desde o fechamento) —
 * contém `PENDING_ATTACHMENT`/`REJECTED`/`IN_REVIEW`, que é a base das
 * pendências: as duas vêm da MESMA consulta (ver `unpaid` abaixo). */
const UNPAID_STATUSES: StatementStatus[] = [
  'CLOSED',
  'PENDING_ATTACHMENT',
  'SUBMITTED',
  'IN_REVIEW',
  'APPROVED',
  'REJECTED',
]
const STATEMENTS_LIMIT = 200

/**
 * Uma `useQuery` por bloco: um 403 ou erro num bloco não derruba os demais.
 */
export function usePartnerOverview(partnerId: string, now: Date) {
  const { period } = useWorkContext()
  const { canViewMonetaryTotals } = usePermission()
  const effective = period ?? currentPeriod()

  const periodParams = {
    establishment: partnerId,
    period: effective,
    limit: STATEMENTS_LIMIT,
  }
  const periodStatements = useQuery({
    queryKey: queryKeys.statements.list(periodParams),
    queryFn: () => listStatements(periodParams),
    enabled: canViewMonetaryTotals,
    select: (page) => ({
      repasseCents: sumRepasseCents(page.items),
      pendingCents: sumPendingPaymentCents(page.items),
    }),
  })

  const voucherParams = {
    establishment: partnerId,
    period: effective,
    status: 'CONSUMED',
    limit: 1,
    // Sem `withTotals` a API não agrega nada e `totals` nunca chega (PP-58).
    withTotals: true,
  }
  const consumed = useQuery({
    queryKey: queryKeys.vouchers.totals(voucherParams),
    queryFn: () => listVouchers(voucherParams),
  })

  // Aging e Pendências derivam do MESMO conjunto (`PENDENCY_STATUSES` está
  // contido em `UNPAID_STATUSES`): uma consulta só, com `fetchAllStatements`
  // pra não truncar em silêncio nos 200 primeiros de uma conta com mais
  // extratos não pagos/pendentes do que isso.
  const unpaidParams = {
    establishment: partnerId,
    status: UNPAID_STATUSES,
  }
  const unpaid = useQuery({
    queryKey: queryKeys.statements.allForEstablishment(partnerId, 'unpaid'),
    queryFn: () => fetchAllStatements(unpaidParams),
    select: (page) => ({
      aging: agingBuckets(page.items, now),
      pendencies: buildPendencies(page.items, now),
    }),
  })
  const aging = { ...unpaid, data: unpaid.data?.aging }
  const pendencies = { ...unpaid, data: unpaid.data?.pendencies }

  // O endpoint não tem filtro por estabelecimento (PP-105): baixa o resumo de
  // todos e filtra aqui por `establishmentId === partnerId`.
  const summary = useQuery({
    queryKey: queryKeys.dashboard.summary(effective),
    queryFn: () => getDashboardSummary({ from: effective, to: effective }),
    // Resposta sem corpo ou sem `establishments` vira "—", não erro do bloco.
    select: (data) => data?.establishments?.find((e) => e.establishment.id === partnerId) ?? null,
  })

  return { periodStatements, consumed, aging, pendencies, summary }
}
