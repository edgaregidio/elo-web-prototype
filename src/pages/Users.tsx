import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Edit, Plus, User as UserIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { PageHeader } from '../components/@core/PageHeader'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
import { TruncatedText } from '../components/list/TruncatedText'
import { usePermission } from '../features/auth/hooks/use-permission'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { listUsers } from '../features/users/api/users-api'
import type { ListUsersParams, PasswordStatusFilter } from '../features/users/api/users-api'
import type { User } from '../features/users/types/user.types'
import { PASSWORD_STATUS_FILTER_LABEL } from '../features/users/password-state'
import { PasswordStateBadge } from '../features/users/PasswordStateBadge'
import { usePageNowMs } from '../features/users/use-page-now-ms'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

/**
 * Referência estável para quando `usersQuery.data` ainda não chegou — um
 * array literal `[]` direto no JSX/memo criaria uma referência nova a cada
 * render e invalidaria o cache de `usePageNowMs` sem necessidade (revisão
 * da PR #119, achado 1 — o mesmo cuidado documentado lá).
 */
const NO_USERS: User[] = []

const PASSWORD_STATUS_VALUES = Object.keys(PASSWORD_STATUS_FILTER_LABEL) as PasswordStatusFilter[]

export function Users() {
  const navigate = useNavigate()
  const { hasPermission } = usePermission()
  const list = useListState({
    filters: ['active', 'role', 'establishment', 'pagana', 'passwordStatus'],
    defaults: { active: 'true' },
    quickFilters: ['active'],
    defaultSort: 'name',
  })

  // The sentinel 'ALL' exists only for the UI (the "Todos" tab needs an
  // explicit value to beat the 'true' default); the API doesn't know that
  // value — absence of the param already means "todos os status". Mirrors
  // Vouchers.tsx's identical 'status' handling.
  const apiParams = useMemo(() => {
    const params = { ...list.queryParams }
    if (params.active === 'ALL') delete params.active
    // Um valor antigo (digitado à mão, de uma URL salva, ou de uma versão
    // futura) vai direto pra API sem isso: o spec é `kind: 'enum'`, a API
    // recusa com 400, e a lista cai no estado de erro pra sempre — com o
    // chip ainda dizendo que o filtro está ativo (revisão da PR #119,
    // achado 8).
    if (
      params.passwordStatus &&
      !PASSWORD_STATUS_VALUES.includes(params.passwordStatus as PasswordStatusFilter)
    ) {
      delete params.passwordStatus
    }
    return params
  }, [list.queryParams])

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(apiParams),
    queryFn: () => listUsers(apiParams as ListUsersParams),
  })

  // `nowMs` da PÁGINA (ver `usePageNowMs`) — um timer só, pro próximo
  // vencimento entre os usuários desta página, não um por linha (revisão da
  // PR #119, achado 1). Os vencimentos são contados a partir de quando a
  // resposta chegou (`dataUpdatedAt`), com os segundos que a API mandou
  // (PP-243), sem relógio do servidor.
  const receivedAtMs = usersQuery.dataUpdatedAt
  const nowMs = usePageNowMs(usersQuery.data?.items ?? NO_USERS, receivedAtMs)

  // Só id e rótulo: `GET /profiles` traz os dois (sem os arquivados) e aceita
  // `canManageUsers` OU `canManageCompanyMembers`.
  const rolesQuery = useQuery({
    queryKey: queryKeys.profiles.list(),
    queryFn: listProfiles,
  })

  const roleLabelById = useMemo(() => {
    if (!rolesQuery.data) return {}
    return Object.fromEntries(rolesQuery.data.map((role) => [role.id, role.label || role.name]))
  }, [rolesQuery.data])

  const handleEdit = useCallback(
    (userId: string) => {
      // `/usuarios/:userId` decide sozinha (UserDetailRoute): GavUserPage ou
      // UserFormRoute, conforme o usuário tiver ou não estabelecimento.
      navigate(`/usuarios/${userId}`)
    },
    [navigate],
  )

  const columns = useMemo<ColumnDef<User, unknown>[]>(
    () => [
      {
        id: 'user',
        header: 'Usuário',
        meta: { sortKey: 'name', cardRole: 'title', priority: 'high' },
        cell: ({ row }) => (
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <UserIcon size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-text-base truncate">
                <TruncatedText
                  value={row.original.name || row.original.email || row.original.login}
                />
              </p>
              {/* PP-250: o e-mail é a identidade (e o de entrar); o `login`
                  não aparece mais. Conta legada sem e-mail: dito com todas as
                  letras, em vez de um login que não serve para entrar. */}
              <p className="text-xs font-semibold text-text-muted truncate">
                <TruncatedText value={row.original.email ?? 'Sem e-mail cadastrado'} />
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'role',
        header: 'Perfil',
        // Classificação secundária do usuário (nome/e-mail já identificam a
        // linha): some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) => (
          <TruncatedText
            value={
              typeof row.original.role === 'string'
                ? (roleLabelById[row.original.role] ?? row.original.role)
                : row.original.role?.label || row.original.role?.name || 'Sem Perfil'
            }
            className="text-sm font-semibold text-text-muted"
          />
        ),
      },
      {
        id: 'establishment',
        header: 'Parceiro',
        cell: ({ row }) => (
          /*
            A API embute `establishment: { id, name }` em cada usuário, então
            o nome vem na própria linha. Havia aqui um mapa id→nome montado de
            uma segunda consulta de 200 parceiros — que ainda deixava a coluna
            vazia acima de 200.
          */
          <TruncatedText
            value={
              row.original.establishment?.name ??
              (row.original.pagana
                ? 'Pagana'
                : row.original.establishmentId
                  ? 'Não informado'
                  : '—')
            }
            className="text-sm font-bold text-text-base"
          />
        ),
      },
      {
        id: 'status',
        header: 'Status',
        meta: { cardRole: 'highlight' },
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={row.original.active ? 'green' : 'red'}
              label={row.original.active ? 'Ativo' : 'Inativo'}
            />
            <PasswordStateBadge user={row.original} nowMs={nowMs} receivedAtMs={receivedAtMs} />
          </div>
        ),
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right', essential: true, cardRole: 'actions' },
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleEdit(row.original.id)
              }}
              title="Editar Usuário"
              aria-label="Editar Usuário"
              className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
            >
              <Edit size={18} />
            </button>
          </div>
        ),
      },
    ],
    [handleEdit, roleLabelById, nowMs, receivedAtMs],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Administração' },
          { label: 'Usuários' },
        ]}
        title="Usuários"
        subtitle="Gerencie usuários e perfis de acesso."
        primaryAction={
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/usuarios/novo')}
              className="rounded-2xl border border-border px-5 py-3 text-sm font-semibold"
            >
              Novo usuário parceiro
            </button>
            {hasPermission('canManageMasterData') && (
              <button
                type="button"
                onClick={() => navigate('/usuarios/gav/novo')}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors"
              >
                <Plus size={18} /> Novo usuário GAV
              </button>
            )}
          </div>
        }
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Nome, e-mail, perfil ou parceiro..."
        quickFilters={
          <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: 'ALL', label: 'Todos' },
              { id: 'true', label: 'Ativos' },
              { id: 'false', label: 'Inativos' },
            ].map((tab) => {
              const isActive = (list.filters.active ?? 'true') === tab.id
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => list.setFilter('active', tab.id)}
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
            name: 'role',
            label: 'Perfil',
            options: (rolesQuery.data ?? []).map((role) => ({
              value: role.id,
              label: role.label || role.name,
            })),
          },
          ...(hasPermission('canManageMasterData')
            ? [
                {
                  type: 'select' as const,
                  name: 'establishment',
                  label: 'Parceiro',
                  searchPlaceholder: 'Buscar parceiro...',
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
              ]
            : []),
          {
            type: 'select',
            name: 'pagana',
            label: 'Origem',
            options: [
              { value: 'true', label: 'Somente Pagana' },
              { value: 'false', label: 'Somente parceiros' },
            ],
          },
          {
            type: 'select',
            name: 'passwordStatus',
            label: 'Senha',
            options: PASSWORD_STATUS_VALUES.map((value) => ({
              value,
              label: PASSWORD_STATUS_FILTER_LABEL[value],
            })),
          },
        ]}
      />

      <DataTable
        columns={columns}
        listId={LIST_IDS.users}
        data={usersQuery.data?.items ?? []}
        total={usersQuery.data?.total ?? 0}
        list={list}
        isPending={usersQuery.isPending}
        isError={usersQuery.isError}
        onRetry={() => void usersQuery.refetch()}
        emptyMessage="Nenhum usuário encontrado."
      />
    </div>
  )
}
