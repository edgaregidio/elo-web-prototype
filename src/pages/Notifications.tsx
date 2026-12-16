import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { PageHeader } from '../components/@core/PageHeader'
import { StatusBadge } from '../components/list/StatusBadge'
import { listNotifications } from '../features/notifications/api/notifications-api'
import { NotificationPreferences } from '../features/notifications/components/NotificationPreferences'
import { NotificationTypeIcon } from '../features/notifications/components/NotificationTypeIcon'
import { useMarkManyRead, useMarkRead } from '../features/notifications/hooks/use-mark-read'
import { linkFor } from '../features/notifications/link-for'
import {
  notificationTypesFor,
  NOTIFICATION_TYPE_LABEL,
  type ListNotificationsParams,
  type NotificationItem,
  notificationTypeLabel,
} from '../features/notifications/types/notification.types'
import { useListState } from '../hooks/use-list-state'
import { formatDateTime, formatRelative } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { useCanReach } from '../features/notifications/hooks/use-can-reach'
import { usePartnerArea } from '../features/auth/permissions/use-partner-area'
import { LIST_IDS } from '../components/list/list-ids'

const STATUS_OPTIONS = [
  { id: 'todas', label: 'Todas' },
  { id: 'nao-lidas', label: 'Não lidas' },
  { id: 'lidas', label: 'Lidas' },
] as const

const STATUS_VALUES = STATUS_OPTIONS.map((option) => option.id)

/** `?aba=preferencias` abre a aba de preferências; sem o parâmetro, a caixa. */
const TAB_PARAM = 'aba'
const PREFERENCES_TAB = 'preferencias'

interface InboxTableMeta {
  selected: ReadonlySet<string>
  toggle: (id: string) => void
  allUnreadSelected: boolean
  toggleAll: () => void
  unreadOnPage: number
}

/** O teto de `limit` de `GET /notifications`. */
const MAX_LIMIT = 100

const PANEL_ID = 'notificacoes-painel'
const tabId = (id: 'inbox' | 'preferences') => `notificacoes-aba-${id}`

const selectClass =
  'h-11 rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary'

/**
 * A caixa de notificações (PP-91): `/notificacoes`, para todo perfil, com ou
 * sem vínculo. Filtros na URL (`status`, `type`, `page`, `limit`); não há
 * busca porque a API não tem. A aba "Preferências" é a matriz tipo × canal.
 */
export function Notifications() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get(TAB_PARAM) === PREFERENCES_TAB ? 'preferences' : 'inbox'

  const setTab = (next: 'inbox' | 'preferences') => {
    const params = new URLSearchParams(searchParams)
    if (next === 'preferences') params.set(TAB_PARAM, PREFERENCES_TAB)
    else params.delete(TAB_PARAM)
    setSearchParams(params, { replace: true })
  }

  const tabs = [
    { id: 'inbox' as const, label: 'Caixa de entrada' },
    { id: 'preferences' as const, label: 'Preferências' },
  ]

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Notificações' }]}
        title="Notificações"
        subtitle="Avisos de extratos, exceções, vouchers e da sua conta."
      />

      <div
        role="tablist"
        aria-label="Abas de notificações"
        className="flex gap-1 border-b border-border"
        onKeyDown={(event) => {
          // Padrão ARIA de abas: setas (e Home/End) trocam de aba e levam o foco.
          const index = tabs.findIndex((item) => item.id === tab)
          let next: number | null = null
          if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
          if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
          if (event.key === 'Home') next = 0
          if (event.key === 'End') next = tabs.length - 1
          if (next === null) return
          event.preventDefault()
          setTab(tabs[next].id)
          document.getElementById(tabId(tabs[next].id))?.focus()
        }}
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            id={tabId(item.id)}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={PANEL_ID}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-primary text-primary'
                : 'border-transparent text-text-muted hover:text-text-base'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(tab)}>
        {tab === 'preferences' ? <NotificationPreferences /> : <NotificationInbox />}
      </div>
    </div>
  )
}

function NotificationInbox() {
  const navigate = useNavigate()
  // Conta de estabelecimento: só os seis tipos que chegam a ela, e destinos do
  // Partner Web (PP-626).
  const partner = usePartnerArea()
  const types = notificationTypesFor(partner)
  const list = useListState({
    filters: ['status', 'type'],
    quickFilters: ['status'],
    filterOptions: { status: STATUS_VALUES, type: types },
    // A API aceita `limit` em [1, 100] e responde 400 fora disso.
    maxLimit: MAX_LIMIT,
    // Sem restaurar filtros da sessão: "Ver todas" (no sino) e o menu da conta
    // levam a `/notificacoes` sem query, e esperam a caixa inteira.
    persist: false,
  })
  // Só o `mutate` (estável): o objeto da mutação muda de identidade a cada
  // estado e refaria as colunas da tabela a cada clique.
  const { mutate: markRead } = useMarkRead()
  const markMany = useMarkManyRead()
  const canReach = useCanReach()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())

  const apiParams = useMemo<ListNotificationsParams>(() => {
    const { status, type, limit, offset } = list.queryParams
    const params: ListNotificationsParams = { limit: Number(limit), offset: Number(offset) }
    if (status === 'nao-lidas') params.unread = true
    if (status === 'lidas') params.unread = false
    if (typeof type === 'string' && type) params.type = type
    return params
  }, [list.queryParams])

  const query = useQuery({
    queryKey: queryKeys.notifications.list({ ...apiParams }),
    queryFn: () => listNotifications(apiParams),
  })

  const items = useMemo(() => query.data?.items ?? [], [query.data])

  // Uma página além do fim — marcar como lida a última página de "Não lidas"
  // a esvazia — volta à última página que tem itens, em vez de mostrar a
  // caixa vazia com itens nas páginas de antes.
  const total = query.data?.total ?? 0
  const { page, limit: pageSize, setPage } = list
  useEffect(() => {
    if (query.isFetching || items.length > 0 || total === 0 || page <= 1) return
    setPage(Math.max(1, Math.ceil(total / pageSize)))
  }, [query.isFetching, items.length, total, page, pageSize, setPage])
  const unreadOnPage = useMemo(() => items.filter((item) => !item.readAt), [items])
  // Só o que ainda está na página e não lido conta como selecionado: uma
  // releitura que marcou algo lido (ou trocou de página) tira da seleção.
  const selectedIds = useMemo(
    () => unreadOnPage.filter((item) => selected.has(item.id)).map((item) => item.id),
    [unreadOnPage, selected],
  )

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // A seleção é da página: trocar de página (ou de tamanho) começa do zero, em
  // vez de guardar marcas de outra página que voltariam depois.
  const pageKey = `${list.page}:${list.limit}`
  const [selectionPage, setSelectionPage] = useState(pageKey)
  if (selectionPage !== pageKey) {
    setSelectionPage(pageKey)
    setSelected(new Set())
  }

  const allUnreadSelected = unreadOnPage.length > 0 && selectedIds.length === unreadOnPage.length
  const toggleAll = useCallback(() => {
    setSelected(allUnreadSelected ? new Set() : new Set(unreadOnPage.map((item) => item.id)))
  }, [allUnreadSelected, unreadOnPage])

  const markSelected = () => {
    // A seleção fica: o que deu certo vira lido e sai dela sozinho (só conta
    // o não lido da página); o que falhou volta não lido ainda marcado, pronto
    // para tentar de novo.
    if (selectedIds.length > 0) markMany.mutate(selectedIds)
  }

  const open = useCallback(
    (item: NotificationItem) => {
      if (!item.readAt) markRead(item.id)
      const href = linkFor(item, { canReach, partner })
      if (href) navigate(href)
    },
    [markRead, navigate, canReach, partner],
  )

  const tableMeta: InboxTableMeta = {
    selected,
    toggle,
    allUnreadSelected,
    toggleAll,
    unreadOnPage: unreadOnPage.length,
  }

  const columns = useMemo<ColumnDef<NotificationItem, unknown>[]>(
    () => [
      {
        id: 'select',
        // Lê a seleção por `table.options.meta` (como a FinanceQueue), e não por
        // closure: uma closure nova a cada marca refaria as colunas, a linha
        // remontaria e o checkbox perderia o foco do teclado.
        header: ({ table }) => {
          const meta = table.options.meta as InboxTableMeta
          return meta.unreadOnPage > 0 ? (
            <input
              type="checkbox"
              aria-label="Selecionar todas as não lidas da página"
              checked={meta.allUnreadSelected}
              onChange={meta.toggleAll}
              className="size-4 accent-primary cursor-pointer"
            />
          ) : null
        },
        meta: { interactive: true },
        cell: ({ row, table }) => {
          const meta = table.options.meta as InboxTableMeta
          return row.original.readAt ? null : (
            <input
              type="checkbox"
              aria-label={`Selecionar ${row.original.title}`}
              checked={meta.selected.has(row.original.id)}
              onChange={() => meta.toggle(row.original.id)}
              className="size-4 accent-primary cursor-pointer"
            />
          )
        },
      },
      {
        id: 'date',
        header: 'Data',
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="text-sm font-bold text-text-base whitespace-nowrap">
              {formatDateTime(row.original.createdAt)}
            </p>
            <p className="text-xs font-semibold text-text-muted">
              {formatRelative(row.original.createdAt)}
            </p>
          </div>
        ),
      },
      {
        id: 'type',
        header: 'Tipo',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 min-w-0">
            <NotificationTypeIcon type={row.original.type} />
            <span className="text-sm font-semibold text-text-muted whitespace-nowrap">
              {notificationTypeLabel(row.original.type)}
            </span>
          </div>
        ),
      },
      {
        id: 'message',
        header: 'Mensagem',
        cell: ({ row }) => (
          <div className="min-w-0 flex flex-col gap-1">
            <p
              className={`text-sm ${row.original.readAt ? 'font-semibold text-text-muted' : 'font-bold text-text-base'}`}
            >
              {row.original.title}
            </p>
            <p className="text-xs text-text-muted">{row.original.body}</p>
            <div>
              <StatusBadge
                tone={row.original.readAt ? 'slate' : 'amber'}
                label={row.original.readAt ? 'Lida' : 'Não lida'}
              />
            </div>
          </div>
        ),
      },
      {
        id: 'actions',
        header: 'Ação',
        meta: { align: 'right', interactive: true },
        cell: ({ row }) => {
          const href = linkFor(row.original, { canReach, partner })
          if (href) {
            return (
              <button
                type="button"
                onClick={() => open(row.original)}
                aria-label={`Abrir ${row.original.title}`}
                title="Abrir"
                className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-bold text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
              >
                <ExternalLink size={14} aria-hidden="true" /> Abrir
              </button>
            )
          }
          if (row.original.readAt) return null
          return (
            <button
              type="button"
              onClick={() => markRead(row.original.id)}
              aria-label={`Marcar como lida ${row.original.title}`}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-bold text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
            >
              Marcar como lida
            </button>
          )
        },
      },
    ],
    [canReach, markRead, open, partner],
  )

  const status = list.filters.status ?? 'todas'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
        <div className="flex items-center gap-1 bg-card border border-border p-1.5 rounded-2xl overflow-x-auto">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setSelected(new Set())
                list.setFilter('status', option.id === 'todas' ? null : option.id)
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                status === option.id
                  ? 'bg-primary text-white'
                  : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="notifications-type"
            className="text-xs font-bold text-text-muted uppercase tracking-wider"
          >
            Tipo
          </label>
          <select
            id="notifications-type"
            value={list.filters.type ?? ''}
            onChange={(event) => {
              setSelected(new Set())
              list.setFilter('type', event.target.value || null)
            }}
            className={selectClass}
          >
            <option value="">Todos</option>
            {types.map((type) => (
              <option key={type} value={type}>
                {NOTIFICATION_TYPE_LABEL[type]}
              </option>
            ))}
          </select>
        </div>

        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={markSelected}
            className="lg:ml-auto rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors cursor-pointer"
          >
            Marcar como lidas ({selectedIds.length})
          </button>
        )}
      </div>

      <DataTable
        listId={LIST_IDS.notifications}
        tableMeta={tableMeta}
        columns={columns}
        data={items}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        onRowClick={open}
        emptyMessage={
          list.queryParams.status || list.queryParams.type
            ? 'Nenhuma notificação com esses filtros.'
            : 'Você ainda não tem notificações. Avisos de extratos e exceções aparecem aqui.'
        }
      />
    </div>
  )
}
