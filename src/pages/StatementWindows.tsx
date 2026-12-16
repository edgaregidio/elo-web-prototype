import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileUp, History, Pencil } from 'lucide-react'
import { Can } from '../features/auth/components/Can'
import { PageHeader } from '../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { ListToolbar } from '../components/list/ListToolbar'
import { StatusBadge } from '../components/list/StatusBadge'
import { useListState } from '../hooks/use-list-state'
import { formatPeriodLabel } from '../lib/period'
import { queryKeys } from '../lib/query/query-keys'
import { formatDaysSince } from '../features/statements/monthly-closing'
import { listStatementWindows } from '../features/statement-windows/api/statement-windows-api'
import { ClosingDayDialog } from '../features/statement-windows/components/ClosingDayDialog'
import { ClosingWindowHistoryDrawer } from '../features/statement-windows/components/ClosingWindowHistoryDrawer'
import {
  CLOSING_DAYS,
  LAST_CLOSING_DAY,
  SITUATION_LABELS,
  closingDateOf,
  closingDayLabel,
  scheduledChangeLabel,
  sendInvoiceHref,
  situationTone,
} from '../features/statement-windows/statement-windows'
import {
  STATEMENT_WINDOW_SITUATIONS,
  type ListStatementWindowsParams,
  type StatementWindow,
} from '../features/statement-windows/types/statement-window.types'

const CLOSING_DAY_VALUES = [LAST_CLOSING_DAY, ...CLOSING_DAYS.map(String)] as const

const CLOSING_DAY_OPTIONS = [
  { value: LAST_CLOSING_DAY, label: 'Último dia do mês' },
  ...CLOSING_DAYS.map((d) => ({ value: String(d), label: `Dia ${d}` })),
]

const ACTION_BUTTON =
  'inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer'

/**
 * Janelas de fechamento dos parceiros (PP-68): o dia de fechamento de cada um,
 * a troca agendada, o próximo fechamento e a situação da NF do último período
 * fechado. A API recorta pelo vínculo de quem chama (PP-138).
 */
export function StatementWindows() {
  const [editing, setEditing] = useState<StatementWindow | null>(null)
  const [historyOf, setHistoryOf] = useState<StatementWindow | null>(null)

  const list = useListState({
    filters: ['situation', 'closingDay'],
    quickFilters: ['situation'],
    filterOptions: {
      situation: STATEMENT_WINDOW_SITUATIONS,
      closingDay: CLOSING_DAY_VALUES,
    },
    defaultSort: 'name',
    // O teto de `limit` em `GET /statement-windows`: um `?limit=` maior na URL
    // seria 400 permanente.
    maxLimit: 200,
  })

  const apiParams = list.queryParams as ListStatementWindowsParams

  const windowsQuery = useQuery({
    queryKey: queryKeys.statementWindows.list(list.queryParams),
    queryFn: () => listStatementWindows(apiParams),
  })

  const columns = useMemo<ColumnDef<StatementWindow, unknown>[]>(
    () => [
      {
        id: 'partner',
        header: 'Parceiro',
        meta: { sortKey: 'name', essential: true, cardRole: 'title' },
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-bold text-text-base">{row.original.name}</p>
            {row.original.billingCompany && (
              <p className="text-xs font-semibold text-text-muted">
                Fatura contra {row.original.billingCompany.name}
              </p>
            )}
          </div>
        ),
      },
      {
        id: 'closingDay',
        header: 'Dia de fechamento',
        cell: ({ row }) => {
          const scheduled = scheduledChangeLabel(row.original)
          return (
            <div>
              <p className="text-sm font-bold text-text-base">
                {closingDayLabel(row.original.statementClosingDay)}
              </p>
              {scheduled && (
                <p className="text-xs font-semibold text-amber-600">Troca agendada: {scheduled}</p>
              )}
            </div>
          )
        },
      },
      {
        id: 'nextClose',
        header: 'Próximo fechamento',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-base">
            {closingDateOf(row.original.nextStatementCloseAt)}
          </span>
        ),
      },
      {
        id: 'lastClosed',
        header: 'Último período fechado',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">
            {row.original.lastClosedPeriod
              ? formatPeriodLabel(row.original.lastClosedPeriod.period)
              : '—'}
          </span>
        ),
      },
      {
        id: 'situation',
        header: 'Situação',
        cell: ({ row }) => {
          const { situation, lastClosedPeriod } = row.original
          const closedAt = lastClosedPeriod?.closedAt
          return (
            <div className="flex flex-col items-start gap-1">
              <StatusBadge tone={situationTone(situation)} label={SITUATION_LABELS[situation]} />
              {situation === 'AWAITING_INVOICE' && closedAt && (
                <span className="text-xs font-semibold text-text-muted">
                  Fechado {formatDaysSince(closedAt)}
                </span>
              )}
            </div>
          )
        },
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right', interactive: true },
        cell: ({ row }) => {
          const sendHref = sendInvoiceHref(row.original)
          return (
            <div className="inline-flex flex-wrap items-center justify-end gap-2">
              {/* A página do extrato e o Fechamento mensal exigem
                  `canReviewStatements` — sem a flag o atalho levaria a um
                  redirecionamento, então ele nem aparece. */}
              {sendHref && (
                <Can perform="canReviewStatements">
                  <Link
                    to={sendHref}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-600 transition-colors"
                  >
                    <FileUp size={14} /> Enviar NF
                  </Link>
                </Can>
              )}
              <button
                type="button"
                onClick={() => setEditing(row.original)}
                aria-label={`Alterar dia de fechamento de ${row.original.name}`}
                className={ACTION_BUTTON}
              >
                <Pencil size={14} /> Alterar dia
              </button>
              <button
                type="button"
                onClick={() => setHistoryOf(row.original)}
                aria-label={`Histórico de ${row.original.name}`}
                className={ACTION_BUTTON}
              >
                <History size={14} /> Histórico
              </button>
            </div>
          )
        },
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Financeiro' },
          { label: 'Janelas de fechamento' },
        ]}
        title="Janelas de fechamento"
        subtitle="O dia em que o extrato de cada parceiro fecha e a situação da nota fiscal do último período."
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Nome ou CNPJ do parceiro..."
        quickFilters={
          <div className="flex items-center gap-1 bg-card border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: null, label: 'Todas' },
              ...STATEMENT_WINDOW_SITUATIONS.map((s) => ({ id: s, label: SITUATION_LABELS[s] })),
            ].map((tab) => {
              const isActive = (list.filters.situation ?? null) === tab.id
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => list.setFilter('situation', tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        }
        advancedFields={[
          {
            type: 'select' as const,
            name: 'closingDay',
            label: 'Dia de fechamento',
            options: CLOSING_DAY_OPTIONS,
          },
        ]}
      />

      <DataTable
        listId={LIST_IDS.statementWindows}
        columns={columns}
        data={windowsQuery.data?.items ?? []}
        total={windowsQuery.data?.total ?? 0}
        list={list}
        isPending={windowsQuery.isPending}
        isError={windowsQuery.isError}
        onRetry={() => void windowsQuery.refetch()}
        emptyMessage="Nenhum parceiro encontrado."
      />

      {editing && <ClosingDayDialog closingWindow={editing} onClose={() => setEditing(null)} />}
      {historyOf && (
        <ClosingWindowHistoryDrawer
          establishmentId={historyOf.establishmentId}
          establishmentName={historyOf.name}
          onClose={() => setHistoryOf(null)}
        />
      )}
    </div>
  )
}
