import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, Mail, Plus, ShieldCheck, Search, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePermission } from '../features/auth/hooks/use-permission'
import { PaginationControl } from '../components/common/PaginationControl'
import { listEstablishments } from '../features/establishments/api/establishments-api'
import { listRoles } from '../features/roles/api/roles-api'
import { listUsers } from '../features/users/api/users-api'
import { queryKeys } from '../lib/query/query-keys'

type UserStatus = 'Todos' | 'Ativo' | 'Inativo'

export function Users() {
  const navigate = useNavigate()
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<UserStatus>('Ativo')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const { hasPermission } = usePermission()

  const queryParams = useMemo(() => {
    return {
      limit,
      offset: (page - 1) * limit,
      search: searchTerm.trim() || undefined,
      active: statusFilter === 'Todos' ? undefined : statusFilter === 'Ativo',
    }
  }, [page, limit, searchTerm, statusFilter])

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(queryParams),
    queryFn: () => listUsers(queryParams),
  })

  const rolesQuery = useQuery({
    queryKey: queryKeys.roles.list(),
    queryFn: listRoles,
  })

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: () => listEstablishments(),
    enabled: hasPermission('canManageMasterData'),
  })

  const roleLabelById = useMemo(() => {
    if (!rolesQuery.data) return {}
    return Object.fromEntries(
      rolesQuery.data.map((role) => [role.id, role.label || role.name]),
    )
  }, [rolesQuery.data])

  const establishmentNameById = useMemo(() => {
    if (!establishmentsQuery.data) return {}
    const items = Array.isArray(establishmentsQuery.data)
      ? establishmentsQuery.data
      : ((establishmentsQuery.data as { items?: any[] }).items ?? [])
    return Object.fromEntries(items.map((est: any) => [est.id, est.name]))
  }, [establishmentsQuery.data])

  const usersList = usersQuery.data?.items ?? []
  const totalUsers = usersQuery.data?.total ?? 0

  const handleSearchChange = (value: string) => {
    setSearchTerm(value)
    setPage(1)
  }

  const handleStatusFilterChange = (filter: UserStatus) => {
    setStatusFilter(filter)
    setPage(1)
  }

  const handleLimitChange = (newLimit: number) => {
    setLimit(newLimit)
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Usuários
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie usuários e perfis de acesso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/createuser')}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
        >
          <Plus size={18} /> Novo usuário
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            value={searchTerm}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Nome, e-mail, perfil ou parceiro..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary text-sm text-text-base"
          />
        </div>
        <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl">
          {(['Todos', 'Ativo', 'Inativo'] as UserStatus[]).map((filter) => (
            <button
              key={filter}
              onClick={() => handleStatusFilterChange(filter)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                statusFilter === filter
                  ? 'bg-primary text-white'
                  : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {usersQuery.isPending && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Carregando usuários...
          </p>
        )}
        {usersQuery.isError && (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">Não foi possível carregar os usuários.</p>
            <button
              onClick={() => void usersQuery.refetch()}
              className="mt-3 text-sm font-black text-primary"
            >
              Tentar novamente
            </button>
          </div>
        )}
        {usersQuery.isSuccess && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    {['Usuário', 'E-mail', 'Perfil', 'Parceiro', 'Status'].map((label) => (
                      <th
                        key={label}
                        className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {usersList.map((user) => (
                    <tr
                      key={user.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/users/${user.id}/edit`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          navigate(`/users/${user.id}/edit`)
                        }
                      }}
                      className="hover:bg-primary/5 cursor-pointer focus:outline-none focus:bg-primary/5 transition-colors"
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <User size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-text-base truncate">
                              {user.name ?? user.login}
                            </p>
                            <p className="mt-1 text-xs text-text-muted font-medium truncate">
                              {user.login}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <div className="flex items-center gap-2">
                          <span className="truncate">{user.email ?? '—'}</span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-text-base">
                        <div className="flex items-center gap-2">
                          <span className="truncate">
                            {roleLabelById[user.roleId] ??
                              (typeof user.role === 'object'
                                ? (user.role.label || user.role.name)
                                : user.role) ??
                              'Sem Perfil'}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-text-base">
                        <div className="flex items-center gap-2">
                          <span className="truncate">
                            {user.establishmentId
                              ? (establishmentNameById[user.establishmentId] ?? 'Não informado')
                              : 'GAV Central'}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5">
                        <span
                          className={`rounded-lg px-3 py-1.5 text-[10px] font-black uppercase ${
                            user.active
                              ? 'bg-green-500/10 text-green-500'
                              : 'bg-red-500/10 text-red-500'
                          }`}
                        >
                          {user.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {usersList.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum usuário encontrado.
                </p>
              )}
            </div>

            <PaginationControl
              total={totalUsers}
              page={page}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={handleLimitChange}
            />
          </>
        )}
      </div>
    </div>
  )
}
