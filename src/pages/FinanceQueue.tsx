import { useMemo, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { PageHeader } from '../components/@core/PageHeader'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { TruncatedText } from '../components/list/TruncatedText'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { usePermission } from '../features/auth/hooks/use-permission'
import { useWorkContext } from '../features/context/use-work-context'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listStatements } from '../features/statements/api/statements-api'
import { attachmentAvailability } from '../features/statements/statement-mappers'
import type {
  ListStatementsParams,
  StatementListItem,
  StatementStatus,
} from '../features/statements/types/statement.types'
import { InvoiceStatus } from '../features/partners/statement-flow/InvoiceStatus'
import { formatCentsBRL, formatDate } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

/**
 * As 7 abas do PP-428 — a fila inteira é só isto reagrupado. "A fechar" junta
 * `OPEN`/`CLOSED`: são status da projeção automática, não do fluxo de revisão
 * (mesmo recorte de `NOT_CLOSED_STATUSES`, monthly-closing.ts), mas aqui viram
 * aba própria em vez de sumirem, porque a fila é o lugar de notar que o
 * fechamento automático não rodou para aquele parceiro.
 */
const TABS: readonly { key: string; label: string; statuses: readonly StatementStatus[] }[] = [
  { key: 'A_FECHAR', label: 'A fechar', statuses: ['OPEN', 'CLOSED'] },
  { key: 'PENDING_ATTACHMENT', label: 'Aguardando NF', statuses: ['PENDING_ATTACHMENT'] },
  { key: 'SUBMITTED', label: 'NF recebida', statuses: ['SUBMITTED'] },
  { key: 'IN_REVIEW', label: 'Em análise', statuses: ['IN_REVIEW'] },
  { key: 'APPROVED', label: 'Aprovadas', statuses: ['APPROVED'] },
  { key: 'PAID', label: 'Pagas', statuses: ['PAID'] },
  { key: 'REJECTED', label: 'Rejeitadas', statuses: ['REJECTED'] },
]
const DEFAULT_TAB = 'SUBMITTED'

interface QueueTableMeta {
  selected: Record<string, StatementListItem>
  toggle(item: StatementListItem): void
  allVisibleSelected: boolean
  toggleAllVisible(): void
}

function statusParam(key: string): StatementStatus | StatementStatus[] {
  const tab = TABS.find((t) => t.key === key) ?? TABS.find((t) => t.key === DEFAULT_TAB)!
  return tab.statuses.length === 1 ? tab.statuses[0] : [...tab.statuses]
}

/** `2026-09` -> `09/2026`. */
function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-')
  return month ? `${month}/${year}` : period
}

/** Mesma regra que alimenta o bloqueio de aprovação (monthly-closing.ts). */
function hasInvoice(s: StatementListItem): boolean {
  return (
    s.hasAttachment ?? (s.attachment ? attachmentAvailability(s.attachment) !== 'ABSENT' : false)
  )
}

function statementHref(item: StatementListItem): string {
  return item.establishment ? `/financeiro/extratos/${item.establishment.id}/${item.period}` : ''
}

export function FinanceQueue() {
  const { canViewMonetaryTotals } = usePermission()
  const { companyId, companies } = useWorkContext()
  const companyName = companies.find((c) => c.id === companyId)?.name

  const list = useListState({
    filters: ['status', 'partner', 'period'],
    defaults: { status: DEFAULT_TAB },
    quickFilters: ['status'],
  })

  const apiParams = useMemo<ListStatementsParams>(() => {
    const params: ListStatementsParams = {
      status: statusParam(list.filters.status ?? DEFAULT_TAB),
      limit: list.limit,
      offset: (list.page - 1) * list.limit,
    }
    if (list.sort) params.sort = list.sort
    if (list.filters.partner) params.establishment = list.filters.partner
    if (list.filters.period) params.period = list.filters.period
    if (companyId) params.company = companyId
    return params
  }, [list.filters, list.limit, list.page, list.sort, companyId])

  const query = useQuery({
    queryKey: queryKeys.statements.list(apiParams as Record<string, unknown>),
    queryFn: () => listStatements(apiParams),
  })

  // Contador por aba (PP-428): mesmo recorte de parceiro/período/empresa da
  // aba ativa, só o status muda — para o operador ver, ao trocar de aba, uma
  // contagem coerente com os filtros que já aplicou.
  const countBaseParams = useMemo<ListStatementsParams>(() => {
    const params: ListStatementsParams = {}
    if (list.filters.partner) params.establishment = list.filters.partner
    if (list.filters.period) params.period = list.filters.period
    if (companyId) params.company = companyId
    return params
  }, [list.filters.partner, list.filters.period, companyId])

  const tabCountQueries = useQueries({
    queries: TABS.map((tab) => {
      const params: ListStatementsParams = {
        ...countBaseParams,
        status: tab.statuses.length === 1 ? tab.statuses[0] : [...tab.statuses],
        limit: 1,
      }
      return {
        queryKey: queryKeys.statements.list(params as Record<string, unknown>),
        queryFn: () => listStatements(params),
      }
    }),
  })

  // Seleção guarda o item inteiro, não só o id: a soma em R$ precisa do
  // `totalDueCents` de linhas que podem já não estar na página carregada
  // (o operador selecionou, depois trocou de página). Por isso a chave que
  // zera a seleção NÃO inclui `limit`/`offset` — só os filtros reais (status,
  // parceiro, período, empresa, ordenação): virar página preserva o que já
  // foi marcado; mudar um filtro é que invalida a seleção, porque o conjunto
  // de linhas visível deixou de fazer sentido.
  const { limit: _apiLimit, offset: _apiOffset, ...selectionFilterParams } = apiParams
  const [selected, setSelected] = useState<Record<string, StatementListItem>>({})
  const selectionKey = JSON.stringify(selectionFilterParams)
  const [lastSelectionKey, setLastSelectionKey] = useState(selectionKey)
  if (lastSelectionKey !== selectionKey) {
    setLastSelectionKey(selectionKey)
    setSelected({})
  }

  const toggle = (item: StatementListItem) => {
    setSelected((prev) => {
      const next = { ...prev }
      if (next[item.id]) delete next[item.id]
      else next[item.id] = item
      return next
    })
  }

  const visibleItems = query.data?.items ?? []
  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((item) => selected[item.id])
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = { ...prev }
      for (const item of visibleItems) {
        if (allVisibleSelected) delete next[item.id]
        else next[item.id] = item
      }
      return next
    })
  }

  const selectedItems = Object.values(selected)
  const selectedTotalCents = selectedItems.reduce((sum, item) => sum + item.totalDueCents, 0)

  // `tableMeta` (não o estado por closure) é o que a coluna de seleção lê: um
  // `cell`/`header` fechando sobre `selected` diretamente mudaria de
  // referência a cada clique, e o react-table trataria a célula como um
  // componente novo — remontando a linha inteira (mesmo risco documentado em
  // `PartnerFinancialTab.tsx` para `openStatement`). Via `table.options.meta`
  // o react-table já resolve isto: `columns` fica estável e a leitura é
  // sempre a do render atual.
  const tableMeta: QueueTableMeta = { selected, toggle, allVisibleSelected, toggleAllVisible }

  const columns = useMemo<ColumnDef<StatementListItem, unknown>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => {
          const meta = table.options.meta as QueueTableMeta
          return (
            <input
              type="checkbox"
              checked={meta.allVisibleSelected}
              onChange={() => meta.toggleAllVisible()}
              aria-label="Selecionar todos os extratos desta página"
              className="size-4 cursor-pointer"
            />
          )
        },
        meta: { interactive: true, label: 'Seleção', priority: 'high' },
        cell: ({ row, table }) => {
          const meta = table.options.meta as QueueTableMeta
          return (
            <input
              type="checkbox"
              checked={Boolean(meta.selected[row.original.id])}
              onChange={() => meta.toggle(row.original)}
              aria-label={`Selecionar extrato de ${row.original.establishment?.name ?? 'parceiro'}`}
              className="size-4 cursor-pointer"
            />
          )
        },
      },
      {
        id: 'partner',
        header: 'Parceiro',
        // Identifica a linha (e hospeda o Link dela): nunca pode ser ocultada,
        // senão o seletor deixaria a tabela sem nenhuma coluna (PP-468).
        meta: { essential: true, cardRole: 'title' },
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            <TruncatedText value={row.original.establishment?.name ?? '—'} />
          </span>
        ),
      },
      {
        id: 'period',
        header: 'Período',
        meta: { sortKey: 'period' },
        cell: ({ row }) => <span className="text-sm">{formatPeriodLabel(row.original.period)}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        meta: { cardRole: 'highlight' },
        cell: ({ row }) => <InvoiceStatus status={row.original.status} />,
      },
      {
        id: 'vouchers',
        header: 'Vouchers',
        cell: ({ row }) => <span className="text-sm">{row.original.consumedCount}</span>,
      },
      {
        id: 'exceptions',
        header: 'Exceções',
        // Contagem secundária (normalmente zero): some primeiro em telas
        // estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) => <span className="text-sm">{row.original.exceptionsApprovedCount}</span>,
      },
      {
        id: 'total',
        header: 'Total',
        meta: { align: 'right', requires: { exposesMonetaryTotals: true }, cardRole: 'highlight' },
        cell: ({ row }) => (
          <span className="text-sm font-bold">{formatCentsBRL(row.original.totalDueCents)}</span>
        ),
      },
      {
        id: 'invoice',
        header: 'NF',
        cell: ({ row }) => (
          <span className="text-sm">{hasInvoice(row.original) ? 'Sim' : 'Não'}</span>
        ),
      },
      {
        id: 'statusChangedAt',
        header: 'Última mudança',
        // Timestamp secundário à triagem (status/total já bastam): some
        // primeiro em telas estreitas (PP-470).
        meta: { sortKey: 'statusChangedAt', priority: 'low' },
        cell: ({ row }) => (
          <span className="text-sm text-text-muted">
            {formatDate(row.original.statusChangedAt)}
          </span>
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Financeiro' }]}
        title="Financeiro"
        subtitle="Fila de extratos para revisão — ações ficam na página de cada extrato."
      />

      <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
        {TABS.map((tab, i) => {
          const isActive = (list.filters.status ?? DEFAULT_TAB) === tab.key
          const count = tabCountQueries[i]?.data?.total
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => list.setFilter('status', tab.key)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {tab.label}
              {count !== undefined && <span className="ml-1.5 opacity-70">({count})</span>}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-text-muted">
          Parceiro
          <Combobox
            size="sm"
            namespace="finance-queue-partner"
            value={list.filters.partner ?? null}
            onChange={(id) => list.setFilter('partner', id)}
            fetchOptions={(search) =>
              listEstablishments({ search: search || undefined, limit: PICKER_PAGE_SIZE })
            }
            fetchById={getEstablishment}
            getId={(e) => e.id}
            getLabel={(e) => e.name}
            placeholder="Todos os parceiros"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-text-muted">
          Período
          <input
            type="month"
            value={list.filters.period ?? ''}
            onChange={(e) => list.setFilter('period', e.target.value || null)}
            className="h-11 rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary"
          />
        </label>
        {companyName && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary h-fit mb-0.5">
            Empresa: {companyName}
          </span>
        )}
      </div>

      {selectedItems.length > 0 && (
        <div className="flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/10 px-5 py-3">
          <p className="text-sm font-bold text-primary">
            {selectedItems.length} selecionado{selectedItems.length === 1 ? '' : 's'}
            {canViewMonetaryTotals && <> · {formatCentsBRL(selectedTotalCents)}</>}
          </p>
          <button
            type="button"
            onClick={() => setSelected({})}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:opacity-70 cursor-pointer"
          >
            <X size={14} /> Limpar seleção
          </button>
        </div>
      )}

      <DataTable
        columns={columns}
        listId={LIST_IDS.financeQueue}
        data={visibleItems}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        getRowHref={statementHref}
        emptyMessage="Nenhum extrato com esses filtros."
        minWidth="min-w-[1100px]"
        tableMeta={tableMeta}
      />
    </div>
  )
}
