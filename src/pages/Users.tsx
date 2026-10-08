import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Edit, Plus, User as UserIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
import { usePermission } from '../features/auth/hooks/use-permission'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listRoles } from '../features/roles/api/roles-api'
import { listUsers } from '../features/users/api/users-api'
import type { ListUsersParams } from '../features/users/api/users-api'
import type { User } from '../features/users/types/user.types'
import { PASSWORD_STATE_LABEL, passwordState } from '../features/users/password-state'
import { useServerClockOffset } from '../lib/api/server-clock'
import { queryKeys } from '../lib/query/query-keys'
import { useListState } from '../hooks/use-list-state'

export function Users() {
  const navigate = useNavigate()
  const { hasPermission } = usePermission()
  // `null` enquanto nenhuma resposta disse a hora do servidor: aí nenhum
  // badge de senha afirma "temporária"/"pendente" com base no relógio do
  // navegador (mesma guarda de `UserPasswordActions`, PP-46).
  const clockOffset = useServerClockOffset()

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
    return params
  }, [list.queryParams])

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(apiParams),
    queryFn: () => listUsers(apiParams as ListUsersParams),
  })

  const rolesQuery = useQuery({
    queryKey: queryKeys.roles.list(),
    queryFn: listRoles,
  })

  const roleLabelById = useMemo(() => {
    if (!rolesQuery.data) return {}
    return Object.fromEntries(rolesQuery.data.map((role) => [role.id, role.label || role.name]))
  }, [rolesQuery.data])

  const handleEdit = useCallback(
    (user: User) => {
      navigate(
        (user.establishment?.id ?? user.establishmentId)
          ? `/users/partner/${user.id}`
          : `/users/${user.id}`,
      )
    },
    [navigate],
  )

  const columns = useMemo<ColumnDef<User, unknown>[]>(
    () => [
      {
        id: 'user',
        header: 'Usuário',
        meta: { sortKey: 'name' },
        cell: ({ row }) => (
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <UserIcon size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-text-base truncate">
                {row.original.name ?? row.original.login}
              </p>
              <p className="text-xs font-semibold text-text-muted truncate">
                {row.original.email ?? row.original.login}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'role',
        header: 'Perfil',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">
            {typeof row.original.role === 'string'
              ? (roleLabelById[row.original.role] ?? row.original.role)
              : row.original.role?.label || row.original.role?.name || 'Sem Perfil'}
          </span>
        ),
      },
      {
        id: 'establishment',
        header: 'Parceiro',
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {/*
              A API embute `establishment: { id, name }` em cada usuário, então
              o nome vem na própria linha. Havia aqui um mapa id→nome montado de
              uma segunda consulta de 200 parceiros — que ainda deixava a coluna
              vazia acima de 200.
            */}
            {row.original.establishment?.name ??
              (row.original.pagana
                ? 'Pagana'
                : row.original.establishmentId
                  ? 'Não informado'
                  : '—')}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={row.original.active ? 'green' : 'red'}
              label={row.original.active ? 'Ativo' : 'Inativo'}
            />
            {/*
              `clockOffset === null`: hora do servidor ainda desconhecida —
              nenhum badge, em vez de afirmar "temporária" ou "pendente" com
              base num relógio local que pode estar errado (mesma guarda de
              `UserPasswordActions`, PP-46).
            */}
            {clockOffset !== null &&
              (() => {
                const state = passwordState(row.original, Date.now() + clockOffset)
                if (!state) return null
                return (
                  <StatusBadge
                    tone={state === 'temporary' ? 'slate' : 'amber'}
                    label={PASSWORD_STATE_LABEL[state]}
                  />
                )
              })()}
          </div>
        ),
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleEdit(row.original)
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
    [handleEdit, roleLabelById, clockOffset],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Usuários
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie usuários e perfis de acesso.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/users/partner/new')}
            className="rounded-2xl border border-border px-5 py-3 text-sm font-black"
          >
            Novo usuário parceiro
          </button>
          {hasPermission('canManageMasterData') && (
            <button
              type="button"
              onClick={() => navigate('/users/gav/new')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
            >
              <Plus size={18} /> Novo usuário GAV
            </button>
          )}
        </div>
      </div>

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
            options: [
              { value: 'temporary', label: 'Senha temporária' },
              { value: 'required', label: 'Troca pendente' },
            ],
          },
        ]}
      />

      <DataTable
        columns={columns}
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
