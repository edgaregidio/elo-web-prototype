import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/context/use-auth'
import { usePermission } from '../../auth/hooks/use-permission'
import { currentMonth } from '../../account/account'
import { getAccountSummary } from '../../account/api/account-api'
import { listStatements } from '../../statements/api/statements-api'
import { queryKeys } from '../../../lib/query/query-keys'

export const HOME_STATEMENTS_PARAMS = { limit: 5, sort: '-period' } as const

/**
 * Os dados financeiros do início do parceiro (PP-644): os 5 extratos mais
 * recentes e o saldo da conta no mês corrente. As DUAS consultas só saem com
 * `canViewPartnerStatementPage` e `canViewMonthlyHistory` — a dupla que o app
 * também exige e que as outras telas chamam de acesso restrito; sem ela nada é
 * pedido e o bloco nem é renderizado. As duas falham de forma independente.
 */
export function useHomeFinance() {
  const { can } = usePermission()
  const { user } = useAuth()
  const enabled = can('canViewPartnerStatementPage') && can('canViewMonthlyHistory')
  const establishmentId = user?.establishmentId ?? ''
  const period = currentMonth()

  const statements = useQuery({
    queryKey: queryKeys.statements.list({ ...HOME_STATEMENTS_PARAMS }),
    queryFn: () => listStatements({ ...HOME_STATEMENTS_PARAMS }),
    enabled,
  })

  const balance = useQuery({
    queryKey: queryKeys.account.summary(establishmentId, period),
    queryFn: () => getAccountSummary(establishmentId, { period }),
    enabled: enabled && establishmentId !== '',
  })

  return { enabled, statements, balance }
}
