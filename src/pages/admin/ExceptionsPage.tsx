import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Wifi } from 'lucide-react'
import { DataTable, type ColumnDef } from '../../components/list/DataTable'
import { PageHeader } from '../../components/@core/PageHeader'
import { ListToolbar } from '../../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../../components/common/Combobox'
import { StatusBadge } from '../../components/list/StatusBadge'
import { useListState } from '../../hooks/use-list-state'
import { formatCentsBRL, formatDateTime } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'
import {
  getEstablishment,
  listEstablishments,
} from '../../features/establishments/api/establishments-api'
import {
  listExceptions,
  type ExceptionListItem,
  type ExceptionStatus,
  type ListExceptionsParams,
} from '../../features/exceptions/api/exceptions-api'
import { LIST_IDS } from '../../components/list/list-ids'
import { PARTNERS_READ } from '../../components/@core/nav-items'

const STATUS_TABS: { id: ExceptionStatus; label: string }[] = [
  { id: 'OPEN', label: 'Abertas' },
  { id: 'APPROVED', label: 'Aprovadas' },
  { id: 'SETTLED_PARTIAL', label: 'Parciais' },
  { id: 'REJECTED', label: 'Rejeitadas' },
]

const STATUS_TONE: Record<ExceptionStatus, 'amber' | 'green' | 'red' | 'slate'> = {
  OPEN: 'amber',
  APPROVED: 'green',
  SETTLED_PARTIAL: 'green',
  REJECTED: 'red',
}

/**
 * `/excecoes` (PP-108): a fila de exceções manuais de balcão. Abertas por
 * padrão, como o ticket pede — `useListState` com `status` como quick
 * filter e `defaults: { status: 'OPEN' }`.
 *
 * O filtro de período aqui é o mês de ADJUDICAÇÃO (`period`, documentOnly
 * no backend) — nunca devolve `OPEN` nem `REJECTED` (ver `exceptions-api.ts`).
 * "Aberta entre" é outro filtro (`openedFrom/To`, o incidente), e é esse,
 * não `period`, que faz sentido combinado com a aba Abertas.
 */
export function ExceptionsPage() {
  const navigate = useNavigate()
  const list = useListState({
    filters: ['status', 'establishment', 'period', 'openedFrom', 'openedTo'],
    defaults: { status: 'OPEN' },
    quickFilters: ['status'],
    defaultSort: '-openedAt',
    defaultLimit: 50,
  })

  const params = useMemo(() => {
    const { search: _search, ...rest } = list.queryParams
    return rest
  }, [list.queryParams])

  const query = useQuery({
    queryKey: queryKeys.exceptions.list(params),
    queryFn: () => listExceptions(params as ListExceptionsParams),
  })

  const columns = useMemo<ColumnDef<ExceptionListItem, unknown>[]>(
    () => [
      {
        id: 'protocolCode',
        header: 'Protocolo',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-text-base">{row.original.protocolCode}</span>
            {row.original.provisionalCode && (
              <span className="rounded-full border border-amber-400/60 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-600">
                provisório
              </span>
            )}
          </div>
        ),
      },
      {
        id: 'establishment',
        header: 'Estabelecimento',
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-bold text-text-base">{row.original.establishment.name}</p>
            <p className="text-xs text-text-muted">{row.original.establishment.city}</p>
          </div>
        ),
      },
      {
        id: 'valueClaimedCents',
        header: 'Valor reclamado',
        meta: { sortKey: 'valueClaimedCents' },
        cell: ({ row }) => (
          <span className="font-bold text-text-base">
            {formatCentsBRL(row.original.valueClaimedCents)}
          </span>
        ),
      },
      {
        id: 'openedAt',
        header: 'Aberta em',
        meta: { sortKey: 'openedAt' },
        cell: ({ row }) => <span>{formatDateTime(row.original.openedAt)}</span>,
      },
      {
        id: 'offline',
        header: 'Offline',
        cell: ({ row }) =>
          row.original.offline ? (
            <Wifi size={16} className="text-amber-500" aria-label="Registrada offline" />
          ) : (
            <span className="text-text-muted">—</span>
          ),
      },
      {
        id: 'status',
        header: 'Status',
        meta: { sortKey: 'status' },
        cell: ({ row }) => (
          <StatusBadge
            tone={STATUS_TONE[row.original.status]}
            label={
              STATUS_TABS.find((t) => t.id === row.original.status)?.label ?? row.original.status
            }
          />
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Administração' },
          { label: 'Exceções' },
        ]}
        title="Exceções"
        subtitle="Ocorrências de balcão registradas pelos parceiros, para adjudicar."
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar não disponível em Exceções — use os filtros."
        quickFilters={
          <div className="flex items-center gap-1 bg-card border border-border p-1.5 rounded-2xl overflow-x-auto">
            {STATUS_TABS.map((tab) => {
              const isActive = (list.filters.status ?? 'OPEN') === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => list.setFilter('status', tab.id)}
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
            type: 'select',
            name: 'establishment',
            label: 'Estabelecimento',
            // `GET /establishments` exige uma das duas (ESTABLISHMENT_READERS
            // na API); sem elas o filtro some e nada é chamado (PP-108 AC8).
            requires: PARTNERS_READ,
            searchPlaceholder: 'Buscar estabelecimento...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((e) => ({ value: e.id, label: e.name })) }
            },
            fetchById: async (id: string) => {
              const establishment = await getEstablishment(id)
              return { value: establishment.id, label: establishment.name }
            },
          },
          { type: 'month', name: 'period', label: 'Mês de adjudicação' },
          { type: 'date', name: 'openedFrom', label: 'Aberta de' },
          { type: 'date', name: 'openedTo', label: 'Aberta até' },
        ]}
      />

      <DataTable
        listId={LIST_IDS.exceptions}
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        onRowClick={(item) => navigate(`/excecoes/${item.id}`)}
        emptyMessage={
          // `period` é o mês de ADJUDICAÇÃO: a API nunca devolve Abertas nem
          // Rejeitadas com ele — sem a explicação, a aba vazia pareceria "não há".
          list.filters.period && ['OPEN', 'REJECTED'].includes(list.filters.status ?? 'OPEN')
            ? 'O mês de adjudicação só traz exceções aprovadas ou parciais. Troque de aba ou limpe o mês.'
            : 'Nenhuma exceção com esses filtros.'
        }
      />
    </div>
  )
}
