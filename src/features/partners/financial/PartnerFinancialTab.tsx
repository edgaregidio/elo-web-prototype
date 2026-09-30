import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { useListState } from '../../../hooks/use-list-state'
import { ApiError } from '../../../lib/api/api-error'
import { formatCentsBRL } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { listStatements } from '../../statements/api/statements-api'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
  type StatementListItem,
  type StatementStatus,
} from '../../statements/types/statement.types'
import { toMonthlyStatement } from '../statement-flow/monthly-statement'
import { StatementFlowModals } from '../statement-flow/StatementFlow'
import { useStatementFlow } from '../statement-flow/use-statement-flow'

const STATEMENTS_LIMIT = 200

const STATUS_TONE: Record<StatementStatus, BadgeTone> = {
  OPEN: 'slate',
  CLOSED: 'slate',
  PENDING_ATTACHMENT: 'amber',
  SUBMITTED: 'amber',
  IN_REVIEW: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
  PAID: 'green',
}

const selectClass =
  'h-11 rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary'

/** `2026-09` -> `09/2026`. */
function formatPeriod(period: string): string {
  const [year, month] = period.split('-')
  return month ? `${month}/${year}` : period
}

export function PartnerFinancialTab({ partnerId }: { partnerId: string }) {
  const { canViewMonetaryTotals } = usePermission()
  const flow = useStatementFlow({ establishmentId: partnerId })
  const list = useListState({ filters: ['ano', 'status'] })
  const year = list.filters.ano
  const status = list.filters.status

  // Sem filtros esta é a mesma consulta (mesma chave) que alimenta as opções
  // de ano: os anos vêm dos períodos que o parceiro realmente tem.
  const allParams = { establishment: partnerId, limit: STATEMENTS_LIMIT }
  const allQuery = useQuery({
    queryKey: queryKeys.statements.list(allParams),
    queryFn: () => listStatements(allParams),
  })

  const params = {
    ...allParams,
    ...(year ? { periodFrom: `${year}-01`, periodTo: `${year}-12` } : {}),
    ...(status ? { status: status as StatementStatus } : {}),
  }
  const filtered = Boolean(year || status)
  const listQuery = useQuery({
    queryKey: queryKeys.statements.list(params),
    queryFn: () => listStatements(params),
    enabled: filtered,
  })
  const query = filtered ? listQuery : allQuery

  const years = useMemo(() => {
    const found = new Set((allQuery.data?.items ?? []).map((s) => s.period.slice(0, 4)))
    if (year) found.add(year)
    return [...found].sort((a, b) => b.localeCompare(a))
  }, [allQuery.data, year])

  const rows = useMemo(() => {
    const sorted = [...(query.data?.items ?? [])].sort((a, b) => b.period.localeCompare(a.period))
    const start = (list.page - 1) * list.limit
    return { sorted, page: sorted.slice(start, start + list.limit) }
  }, [query.data, list.page, list.limit])

  const columns = useMemo<ColumnDef<StatementListItem, unknown>[]>(
    () => [
      {
        id: 'period',
        header: 'Período',
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {formatPeriod(row.original.period)}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            tone={STATUS_TONE[row.original.status]}
            label={STATEMENT_STATUS_LABELS[row.original.status]}
          />
        ),
      },
      {
        id: 'vouchers',
        header: 'Vouchers',
        cell: ({ row }) => <span className="text-sm">{row.original.consumedCount}</span>,
      },
      {
        id: 'exceptions',
        header: 'Exceções',
        cell: ({ row }) => <span className="text-sm">{row.original.exceptionsApprovedCount}</span>,
      },
      ...(canViewMonetaryTotals
        ? [
            {
              id: 'total',
              header: 'Total',
              cell: ({ row }) => (
                <span className="text-sm font-bold">{formatCentsBRL(row.original.totalDueCents)}</span>
              ),
            } satisfies ColumnDef<StatementListItem, unknown>,
          ]
        : []),
      {
        id: 'invoice',
        header: 'NF',
        cell: ({ row }) => (
          <span className="text-sm">{row.original.attachment?.present ? 'Sim' : 'Não'}</span>
        ),
      },
      {
        id: 'statusChangedAt',
        header: 'Data do status',
        cell: ({ row }) => (
          <span className="text-sm text-text-muted">
            {new Date(row.original.statusChangedAt).toLocaleDateString('pt-BR')}
          </span>
        ),
      },
    ],
    [canViewMonetaryTotals],
  )

  if (query.error instanceof ApiError && query.error.isForbidden) {
    return <p className="text-sm text-text-muted">Sem permissão para ver este bloco.</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-text-muted">
          Ano
          <select
            className={selectClass}
            value={year ?? ''}
            onChange={(e) => list.setFilter('ano', e.target.value || null)}
          >
            <option value="">Todos</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-text-muted">
          Status
          <select
            className={selectClass}
            value={status ?? ''}
            onChange={(e) => list.setFilter('status', e.target.value || null)}
          >
            <option value="">Todos</option>
            {STATEMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATEMENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <DataTable
        columns={columns}
        data={rows.page}
        total={rows.sorted.length}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        emptyMessage="Nenhum extrato encontrado."
        onRowClick={(row) => void flow.openStatement(toMonthlyStatement(row))}
      />

      <StatementFlowModals flow={flow} />
    </div>
  )
}
