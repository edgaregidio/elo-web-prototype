import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useWorkContext } from '../features/context/use-work-context'
import { withCompany } from '../features/context/with-company'
import { PageHeader } from '../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
import { TruncatedText } from '../components/list/TruncatedText'
import {
  listEstablishments,
  listEstablishmentCities,
  listEstablishmentSegments,
} from '../features/establishments/api/establishments-api'
import type { Establishment } from '../features/establishments/types/establishment.types'
import type { ListEstablishmentsParams } from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

export function Partners() {
  // Só uma escolha desta sessão vai no link (mesma regra do `contextHref`).
  const { companyId, companyExplicit } = useWorkContext()

  const list = useListState({
    filters: ['active', 'city', 'segment'],
    defaults: { active: 'true' },
    quickFilters: ['active'],
    defaultSort: 'name',
  })

  // The sentinel 'ALL' exists only for the UI (the "Todos" tab needs an
  // explicit value to beat the 'true' default); the API doesn't know that
  // value — absence of the param already means "todos os status". Mirrors
  // Vouchers.tsx/Users.tsx's identical 'status'/'active' handling.
  const apiParams = useMemo(() => {
    const params = { ...list.queryParams }
    if (params.active === 'ALL') delete params.active
    return params
  }, [list.queryParams])

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(apiParams),
    queryFn: () => listEstablishments(apiParams as ListEstablishmentsParams),
  })

  const columns = useMemo<ColumnDef<Establishment, unknown>[]>(
    () => [
      {
        id: 'partner',
        header: 'Parceiro',
        meta: { sortKey: 'name', cardRole: 'title', priority: 'high' },
        cell: ({ row }) => (
          <div className="min-w-0">
            <TruncatedText value={row.original.name} className="text-sm font-semibold text-text-base" />
            <p className="text-xs font-normal text-text-muted font-mono">
              {row.original.document || '—'}
            </p>
          </div>
        ),
      },
      {
        id: 'city',
        header: 'Cidade',
        meta: { sortKey: 'city' },
        cell: ({ row }) => (
          <TruncatedText
            value={row.original.city || '—'}
            className="text-sm font-normal text-text-muted"
          />
        ),
      },
      {
        id: 'segment',
        header: 'Segmento',
        // Classificação secundária do parceiro (nome/cidade já identificam a
        // linha): some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) => (
          <span className="text-sm font-normal text-text-base">
            <TruncatedText value={row.original.segment || '—'} />
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        meta: { cardRole: 'highlight' },
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.active ? 'green' : 'red'}
            label={row.original.active ? 'Ativo' : 'Inativo'}
          />
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Parceiros' }]}
        title="Parceiros"
        subtitle="Consulte os estabelecimentos parceiros sincronizados do TSE."
        // Todo parceiro é espelho do TSE (PP-497): o Elo só lê o cadastro.
        badges={<StatusBadge tone="slate" label="Sincronizado do TSE" />}
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Nome, documento, cidade ou segmento..."
        quickFilters={
          <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: 'ALL', label: 'Todos' },
              { id: 'true', label: 'Ativo' },
              { id: 'false', label: 'Inativo' },
            ].map((tab) => {
              const isActive = (list.filters.active ?? 'true') === tab.id
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => list.setFilter('active', tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? 'bg-primary text-white font-semibold' : 'text-text-muted font-medium hover:bg-primary/10'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        }
        advancedFields={[
          // Pickers e nao caixas de texto: `/establishments?city=` casa por
          // IGUALDADE EXATA, entao digitar `sao paulo` nunca acharia
          // `Sao Paulo` -- e a tela nao dizia por que. Escolher de uma lista faz
          // a igualdade exata virar o comportamento certo.
          {
            type: 'select' as const,
            name: 'city',
            label: 'Cidade',
            searchPlaceholder: 'Buscar cidade...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentCities({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((c) => ({ value: c, label: c })) }
            },
            // O valor E o rotulo, entao resolver nao precisa de ida ao servidor.
            fetchById: async (value: string) => ({ value, label: value }),
          },
          {
            type: 'select' as const,
            name: 'segment',
            label: 'Segmento',
            searchPlaceholder: 'Buscar segmento...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentSegments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((seg) => ({ value: seg, label: seg })) }
            },
            fetchById: async (value: string) => ({ value, label: value }),
          },
        ]}
      />

      <DataTable
        columns={columns}
        listId={LIST_IDS.partners}
        data={establishmentsQuery.data?.items ?? []}
        total={establishmentsQuery.data?.total ?? 0}
        list={list}
        isPending={establishmentsQuery.isPending}
        isError={establishmentsQuery.isError}
        onRetry={() => void establishmentsQuery.refetch()}
        emptyMessage="Nenhum parceiro encontrado."
        // `withCompany` (PP-98), como o `GlobalSearch` já faz: abrir o
        // parceiro em nova aba (Ctrl/Cmd/middle-click) não deve perder a
        // empresa escolhida nesta aba — a aba nova começa sem `sessionCompany`
        // e cairia no localStorage (que pode estar desatualizado) ou na
        // primeira empresa (PP-101, revisão #88, achado 3 do round 3).
        getRowHref={(partner) =>
          withCompany(`/parceiros/${partner.id}`, companyExplicit ? companyId : null)
        }
      />
    </div>
  )
}
