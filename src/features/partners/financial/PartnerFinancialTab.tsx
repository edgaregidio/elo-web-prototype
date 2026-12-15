import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { LIST_IDS } from '../../../components/list/list-ids'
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
import { billingLabel, salesUnitLabel, sortBySalesUnit } from '../../statements/sales-unit'
import { attachmentAvailability } from '../../statements/statement-mappers'
import { statementPagePath } from '../../statements/statement-routes'
import { fetchAllStatements } from '../fetch-all-statements'
import { InvoiceStatus } from '../statement-flow/InvoiceStatus'
import { QuantitativeNote } from '../statement-flow/QuantitativeNote'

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

/**
 * Uma linha da tabela (PP-198). O extrato é por sala (PP-197), então um mês
 * pode ter vários: o mês com mais de um ganha uma linha `month` com o total
 * do parceiro, seguida de uma linha por extrato; o mês com um só fica como
 * sempre foi, uma linha `statement` sem cabeçalho nem subtotal.
 */
type TabRow =
  | { kind: 'month'; period: string; count: number; shown: number; totalDueCents: number }
  | { kind: 'statement'; statement: StatementListItem; grouped: boolean }

/**
 * Os extratos agrupados por mês, do mais novo ao mais antigo, e a página
 * corrente — paginada por MÊS, para um mês nunca sair partido entre duas
 * páginas com o total de um lado e as salas do outro.
 *
 * O filtro de status (`matches`) escolhe as LINHAS, não o mês: a linha
 * `month` conta e soma todos os extratos do mês, porque o total dela é o
 * fechamento do parceiro, e um subtotal do recorte seria lido como ele.
 * Pelo mesmo motivo o agrupamento olha o mês inteiro — um mês de três salas
 * com uma só no filtro continua mostrando que há três.
 */
function groupByMonth(
  statements: StatementListItem[],
  matches: (s: StatementListItem) => boolean,
  page: number,
  limit: number,
): { months: number; rows: TabRow[] } {
  const byPeriod = new Map<string, StatementListItem[]>()
  for (const s of statements) {
    byPeriod.set(s.period, [...(byPeriod.get(s.period) ?? []), s])
  }
  const periods = [...byPeriod.keys()]
    .filter((period) => byPeriod.get(period)?.some(matches))
    .sort((a, b) => b.localeCompare(a))
  const start = (page - 1) * limit
  const rows = periods.slice(start, start + limit).flatMap((period): TabRow[] => {
    const month = byPeriod.get(period) ?? []
    const shown = month.filter(matches)
    if (month.length === 1) return [{ kind: 'statement', statement: month[0], grouped: false }]
    return [
      {
        kind: 'month',
        period,
        count: month.length,
        shown: shown.length,
        totalDueCents: month.reduce((sum, s) => sum + s.totalDueCents, 0),
      },
      ...sortBySalesUnit(shown).map((statement): TabRow => ({
        kind: 'statement',
        statement,
        grouped: true,
      })),
    ]
  })
  return { months: periods.length, rows }
}

export function PartnerFinancialTab({ partnerId }: { partnerId: string }) {
  const { hasPermission } = usePermission()
  // As ações do ciclo (iniciar análise, aprovar, rejeitar, confirmar
  // pagamento) saíram desta aba (PP-428 parte D) para a página do extrato —
  // a linha só leva para lá, e só para quem a rota aceita.
  const canOpenStatement = hasPermission('canReviewStatements')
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

  const grouped = useMemo(() => {
    const inYear = (allQuery.data?.items ?? []).filter((s) => !year || s.period.startsWith(year))
    return groupByMonth(inYear, (s) => !status || s.status === status, list.page, list.limit)
  }, [allQuery.data, year, status, list.page, list.limit])

  const columns = useMemo<ColumnDef<TabRow, unknown>[]>(
    () => [
      {
        id: 'period',
        header: 'Período',
        // Identifica a linha: nunca pode ser ocultada, senão o seletor deixaria
        // a tabela sem nenhuma coluna (PP-468). É também a célula do link da
        // linha (`getRowHref`), que só a linha de extrato tem.
        meta: { essential: true, cardRole: 'title' },
        cell: ({ row }) => {
          const r = row.original
          if (r.kind === 'month') {
            return (
              <span className="text-sm font-semibold text-text-base">{formatPeriod(r.period)}</span>
            )
          }
          // Nas linhas de um mês agrupado o período já está no cabeçalho do
          // grupo: a linha recua e some de ênfase, e o nome acessível ganha a
          // sala — três "09/2026" iguais não diriam qual é qual.
          return (
            <span
              aria-label={
                r.grouped
                  ? `${formatPeriod(r.statement.period)} — ${salesUnitLabel(r.statement)}`
                  : undefined
              }
              className={`text-sm font-bold ${r.grouped ? 'pl-4 text-text-muted' : 'text-text-base'}`}
            >
              {formatPeriod(r.statement.period)}
            </span>
          )
        },
      },
      {
        id: 'salesUnit',
        header: 'Sala / CNPJ',
        // A sala e, embaixo, contra quem ela fatura (PP-198). Na linha do mês,
        // o aviso de que o mês tem vários extratos.
        cell: ({ row }) => {
          const r = row.original
          if (r.kind === 'month') {
            return (
              <span data-slot="month-group-note" className="text-sm font-bold text-text-muted">
                Este parceiro tem {r.count} extratos neste mês, um por sala
                {r.shown < r.count && ` — ${r.shown} com este status`}
              </span>
            )
          }
          const billing = billingLabel(r.statement)
          return (
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-bold">{salesUnitLabel(r.statement)}</span>
              {billing && <span className="font-mono text-xs text-text-muted">{billing}</span>}
            </div>
          )
        },
      },
      {
        id: 'status',
        header: 'Status',
        meta: { cardRole: 'highlight' },
        // O mesmo componente da página do extrato, para o status nunca
        // aparecer com cor/rótulo diferente entre as duas telas.
        cell: ({ row }) =>
          row.original.kind === 'statement' ? (
            <InvoiceStatus status={row.original.statement.status} />
          ) : null,
      },
      {
        id: 'vouchers',
        header: 'Vouchers',
        cell: ({ row }) =>
          row.original.kind === 'statement' ? (
            <span className="text-sm">
              {row.original.statement.consumedCount}
              <QuantitativeNote count={row.original.statement.quantitativeCount ?? 0} />
            </span>
          ) : null,
      },
      {
        id: 'exceptions',
        header: 'Exceções',
        // Contagem secundária (normalmente zero), mesma coluna da fila de
        // Financeiro: some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) =>
          row.original.kind === 'statement' ? (
            <span className="text-sm">{row.original.statement.exceptionsApprovedCount}</span>
          ) : null,
      },
      {
        id: 'total',
        header: 'Total',
        meta: { requires: { exposesMonetaryTotals: true }, cardRole: 'highlight' },
        // Na linha do mês, o total do parceiro: a soma dos extratos das
        // salas, que é o fechamento do mês (decisão do dono, 08/10).
        cell: ({ row }) =>
          row.original.kind === 'month' ? (
            <span data-slot="month-total" className="text-sm font-semibold">
              {formatCentsBRL(row.original.totalDueCents)}
            </span>
          ) : (
            <span className="text-sm font-bold">
              {formatCentsBRL(row.original.statement.totalDueCents)}
            </span>
          ),
      },
      {
        id: 'invoice',
        header: 'NF',
        // Pela disponibilidade (PP-62), nunca por `present`, que some em
        // `UNAVAILABLE`: "o storage não respondeu" não é "sem NF".
        cell: ({ row }) =>
          row.original.kind === 'statement' ? (
            <span className="text-sm">{hasInvoice(row.original.statement) ? 'Sim' : 'Não'}</span>
          ) : null,
      },
      {
        id: 'statusChangedAt',
        header: 'Data do status',
        // Timestamp secundário ao próprio status (já visível na coluna
        // 'Status'): some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) =>
          row.original.kind === 'statement' ? (
            <span className="text-sm text-text-muted">
              {formatDate(row.original.statement.statusChangedAt)}
            </span>
          ) : null,
      },
    ],
    [],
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
        listId={LIST_IDS.partnerFinancial}
        data={grouped.rows}
        total={grouped.months}
        list={list}
        isPending={allQuery.isPending}
        isError={allQuery.isError}
        onRetry={() => void allQuery.refetch()}
        emptyMessage="Nenhum extrato encontrado."
        // Cada linha de extrato abre o SEU extrato (`?extrato=`, PP-198); a
        // linha do mês não abre nada — o `''` é "sem link" para o DataTable.
        getRowHref={
          canOpenStatement
            ? (row) =>
                row.kind === 'statement'
                  ? statementPagePath(partnerId, row.statement.period, row.statement.id)
                  : ''
            : undefined
        }
      />

      {allQuery.data && allQuery.data.items.length < allQuery.data.total && (
        <p className="text-xs font-bold text-text-muted">
          Mostrando os {allQuery.data.items.length} de {allQuery.data.total} extratos.
        </p>
      )}
    </div>
  )
}
