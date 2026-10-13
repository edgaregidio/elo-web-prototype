import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { useListState } from '../../../hooks/use-list-state'
import { ApiError } from '../../../lib/api/api-error'
import { formatCentsBRL, formatDate } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
  type StatementListItem,
  type StatementStatus,
} from '../../statements/types/statement.types'
import { attachmentAvailability } from '../../statements/statement-mappers'
import { fetchAllStatements } from '../fetch-all-statements'
import { InvoiceStatus } from '../statement-flow/InvoiceStatus'
import { toMonthlyStatement } from '../statement-flow/monthly-statement'
import { QuantitativeNote } from '../statement-flow/QuantitativeNote'
import { StatementFlowModals } from '../statement-flow/StatementFlow'
import { useStatementFlow } from '../statement-flow/use-statement-flow'

const selectClass =
  'h-11 rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary'

/** Se a NF está registrada — a mesma regra que alimenta o bloqueio da aprovação. */
function hasInvoice(s: StatementListItem): boolean {
  return (
    s.hasAttachment ?? (s.attachment ? attachmentAvailability(s.attachment) !== 'ABSENT' : false)
  )
}

/** `2026-09` -> `09/2026`. */
function formatPeriod(period: string): string {
  const [year, month] = period.split('-')
  return month ? `${month}/${year}` : period
}

export function PartnerFinancialTab({ partnerId }: { partnerId: string }) {
  const { canViewMonetaryTotals } = usePermission()
  const flow = useStatementFlow({ establishmentId: partnerId })
  // `openStatement` muda a cada render; a ref mantém as colunas estáveis (senão
  // o react-table remonta as células e o foco do teclado se perde).
  const openRef = useRef(flow.openStatement)
  useEffect(() => {
    openRef.current = flow.openStatement
  })
  // Lista embutida numa página de detalhe: sem restaurar filtros da sessão
  // (`persist: false`, como a página antiga do parceiro), senão uma visita
  // sem query reabriria o recorte de outra visita.
  const list = useListState({ filters: ['ano', 'status'], persist: false })
  // Valores inválidos vindos da URL são ignorados (nada de `abc-01` na API).
  const year = /^\d{4}$/.test(list.filters.ano ?? '') ? list.filters.ano : undefined
  const status = STATEMENT_STATUSES.includes(list.filters.status as StatementStatus)
    ? (list.filters.status as StatementStatus)
    : undefined

  // Baixa TODOS os extratos do parceiro (até o teto de segurança) uma vez só
  // — ano/status filtram em cima dos mesmos dados em memória, em vez de
  // disparar outra `fetchAllStatements` (N requisições sequenciais) por
  // combinação de filtro para devolver um subconjunto que já está aqui.
  const allParams = { establishment: partnerId }
  const allQuery = useQuery({
    queryKey: queryKeys.statements.allForEstablishment(partnerId, 'all'),
    queryFn: () => fetchAllStatements(allParams),
  })

  const years = useMemo(() => {
    const found = new Set((allQuery.data?.items ?? []).map((s) => s.period.slice(0, 4)))
    if (year) found.add(year)
    return [...found].sort((a, b) => b.localeCompare(a))
  }, [allQuery.data, year])

  const rows = useMemo(() => {
    const filtered = (allQuery.data?.items ?? []).filter(
      (s) => (!year || s.period.startsWith(year)) && (!status || s.status === status),
    )
    const sorted = filtered.sort((a, b) => b.period.localeCompare(a.period))
    const start = (list.page - 1) * list.limit
    return { sorted, page: sorted.slice(start, start + list.limit) }
  }, [allQuery.data, year, status, list.page, list.limit])

  const columns = useMemo<ColumnDef<StatementListItem, unknown>[]>(
    () => [
      {
        id: 'period',
        header: 'Período',
        cell: ({ row }) => (
          <button
            type="button"
            aria-label={`Abrir extrato ${formatPeriod(row.original.period)}`}
            onClick={() => void openRef.current(toMonthlyStatement(row.original))}
            className="text-sm font-bold text-text-base hover:text-primary cursor-pointer"
          >
            {formatPeriod(row.original.period)}
          </button>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        // O mesmo componente do popover (aberto ao clicar nesta linha), para
        // o status nunca aparecer com cor/rótulo diferente entre os dois.
        cell: ({ row }) => <InvoiceStatus status={row.original.status} />,
      },
      {
        id: 'vouchers',
        header: 'Vouchers',
        cell: ({ row }) => (
          <span className="text-sm">
            {row.original.consumedCount}
            <QuantitativeNote count={row.original.quantitativeCount ?? 0} />
          </span>
        ),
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
                <span className="text-sm font-bold">
                  {formatCentsBRL(row.original.totalDueCents)}
                </span>
              ),
            } satisfies ColumnDef<StatementListItem, unknown>,
          ]
        : []),
      {
        id: 'invoice',
        header: 'NF',
        // Pela disponibilidade (PP-62), nunca por `present`, que some em
        // `UNAVAILABLE`: "o storage não respondeu" não é "sem NF".
        cell: ({ row }) => (
          <span className="text-sm">{hasInvoice(row.original) ? 'Sim' : 'Não'}</span>
        ),
      },
      {
        id: 'statusChangedAt',
        header: 'Data do status',
        cell: ({ row }) => (
          <span className="text-sm text-text-muted">
            {formatDate(row.original.statusChangedAt)}
          </span>
        ),
      },
    ],
    [canViewMonetaryTotals],
  )

  if (allQuery.error instanceof ApiError && allQuery.error.isForbidden) {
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
        isPending={allQuery.isPending}
        isError={allQuery.isError}
        onRetry={() => void allQuery.refetch()}
        emptyMessage="Nenhum extrato encontrado."
        onRowClick={(row) => void flow.openStatement(toMonthlyStatement(row))}
      />

      {allQuery.data && allQuery.data.items.length < allQuery.data.total && (
        <p className="text-xs font-bold text-text-muted">
          Mostrando os {allQuery.data.items.length} de {allQuery.data.total} extratos.
        </p>
      )}

      <StatementFlowModals flow={flow} />
    </div>
  )
}
