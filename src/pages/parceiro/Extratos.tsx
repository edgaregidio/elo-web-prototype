import { LIST_IDS } from '../../components/list/list-ids'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../../components/list/DataTable'
import { ListToolbar } from '../../components/list/ListToolbar'
import { StatusBadge } from '../../components/list/StatusBadge'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { monthLabel, statementTone } from '../../features/partner/statements/statement-view'
import { listStatements } from '../../features/statements/api/statements-api'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
  type ListStatementsParams,
  type StatementListItem,
} from '../../features/statements/types/statement.types'
import { useListState } from '../../hooks/use-list-state'
import { formatCentsBRL } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'

const STATUS_OPTIONS = STATEMENT_STATUSES.map((status) => ({
  value: status,
  label: STATEMENT_STATUS_LABELS[status],
}))

/**
 * `/parceiro/extratos` (PP-540): o histórico mensal do estabelecimento, com os 8
 * estados do extrato e filtro, ordem e paginação feitos pelo servidor. O estado
 * da lista vive na URL (link compartilhável). O "Total acumulado" é o
 * `totals.sumCents` da API — nunca somado na tela — e só aparece com
 * `canViewMonthlyHistory` e com o valor presente.
 */
export function Extratos() {
  const { can } = usePermission()
  const canViewTotal = can('canViewMonthlyHistory')
  const list = useListState({
    filters: ['status', 'period', 'periodFrom', 'periodTo'],
    filterOptions: { status: STATEMENT_STATUSES },
    defaultSort: '-period',
  })

  const params = useMemo<ListStatementsParams>(() => {
    const { limit, offset, status, period, periodFrom, periodTo, sort } = list.queryParams
    return {
      limit: Number(limit),
      offset: Number(offset),
      ...(status ? { status: status as StatementListItem['status'] } : {}),
      ...(period ? { period: String(period) } : {}),
      ...(periodFrom ? { periodFrom: String(periodFrom) } : {}),
      ...(periodTo ? { periodTo: String(periodTo) } : {}),
      ...(sort ? { sort: String(sort) } : {}),
      withTotals: true,
    }
  }, [list.queryParams])

  const query = useQuery({
    queryKey: queryKeys.statements.list({ ...params }),
    queryFn: () => listStatements(params),
    enabled: list.defaultsReady,
  })

  const totalCents = query.data?.totals?.sumCents
  const showTotal = canViewTotal && typeof totalCents === 'number' && Number.isFinite(totalCents)

  const columns = useMemo<ColumnDef<StatementListItem, unknown>[]>(
    () => [
      {
        id: 'period',
        header: 'Mês',
        meta: { sortKey: 'period' },
        cell: ({ row }) => (
          <span className="font-bold capitalize">{monthLabel(row.original.period)}</span>
        ),
      },
      {
        id: 'status',
        header: 'Estado',
        meta: { sortKey: 'statusChangedAt' },
        cell: ({ row }) => (
          <StatusBadge
            tone={statementTone(row.original.status)}
            label={STATEMENT_STATUS_LABELS[row.original.status] ?? row.original.status}
          />
        ),
      },
      {
        id: 'consumedCount',
        header: 'Check-ins',
        cell: ({ row }) => row.original.consumedCount,
      },
      {
        id: 'totalDue',
        header: 'Valor devido',
        meta: { align: 'right', sortKey: 'consumedTotalCents' },
        cell: ({ row }) => formatCentsBRL(row.original.totalDueCents),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Extratos' }]}
        title="Extratos"
        subtitle="O histórico mensal do seu estabelecimento."
      />
      {showTotal && (
        <p className="text-sm font-semibold text-text-base" aria-live="polite">
          Total acumulado {formatCentsBRL(totalCents)}
        </p>
      )}
      <ListToolbar
        list={list}
        searchPlaceholder="Buscar"
        hideSearch
        advancedFields={[
          { type: 'select', name: 'status', label: 'Estado', options: STATUS_OPTIONS },
          { type: 'month', name: 'period', label: 'Mês' },
          { type: 'month', name: 'periodFrom', label: 'A partir de' },
          { type: 'month', name: 'periodTo', label: 'Antes de' },
        ]}
      />
      <DataTable
        listId={LIST_IDS.partnerStatements}
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        getRowHref={(row) => `/parceiro/extratos/${encodeURIComponent(row.id)}`}
        emptyMessage="Nenhum extrato com esses filtros."
      />
    </div>
  )
}
