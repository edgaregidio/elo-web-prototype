import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { TruncatedText } from '../../../components/list/TruncatedText'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { LIST_IDS } from '../../../components/list/list-ids'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { useListState } from '../../../hooks/use-list-state'
import { ApiError } from '../../../lib/api/api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { listProfiles } from '../../profiles/api/profiles-api'
import { listUsers, type ListUsersParams } from '../../users/api/users-api'
import type { User } from '../../users/types/user.types'

export function PartnerUsersTab({ partnerId }: { partnerId: string }) {
  const navigate = useNavigate()
  const list = useListState({ filters: [], defaultSort: 'name', persist: false })

  const params = { ...list.queryParams, establishment: partnerId } as ListUsersParams
  const query = useQuery({
    queryKey: queryKeys.users.list(params as Record<string, unknown>),
    queryFn: () => listUsers(params),
  })
  // Só id e rótulo, que `GET /profiles` também traz (sem os arquivados).
  const rolesQuery = useQuery({ queryKey: queryKeys.profiles.list(), queryFn: listProfiles })

  const roleLabelById = useMemo(() => {
    if (!rolesQuery.data) return {} as Record<string, string>
    return Object.fromEntries(rolesQuery.data.map((r) => [r.id, r.label || r.name]))
  }, [rolesQuery.data])

  const columns = useMemo<ColumnDef<User, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Nome',
        // Identifica a linha (sem coluna de ações própria nesta lista) —
        // "essencial", como `name` em PartnerBenefitsTab (PP-468).
        meta: { sortKey: 'name', essential: true, cardRole: 'title' },
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-base">
            <TruncatedText value={row.original.name ?? row.original.login} />
          </span>
        ),
      },
      {
        id: 'email',
        header: 'E-mail',
        // PP-250: o e-mail é a credencial; o `login` de uma conta legada sem
        // e-mail não serve para entrar — a mesma regra da lista de usuários.
        cell: ({ row }) => (
          <span className="text-sm text-text-muted">
            <TruncatedText value={row.original.email ?? 'Sem e-mail cadastrado'} />
          </span>
        ),
      },
      {
        id: 'role',
        header: 'Perfil',
        // Classificação secundária do usuário (nome/e-mail já identificam a
        // linha), mesma coluna da lista de Usuários: some primeiro em telas
        // estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">
            {typeof row.original.role === 'string'
              ? (roleLabelById[row.original.role] ?? row.original.role)
              : row.original.role?.label || row.original.role?.name || 'Sem Perfil'}
          </span>
        ),
      },
      {
        id: 'active',
        header: 'Ativo',
        meta: { cardRole: 'highlight' },
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.active ? 'green' : 'red'}
            label={row.original.active ? 'Ativo' : 'Inativo'}
          />
        ),
      },
    ],
    [roleLabelById],
  )

  if (query.error instanceof ApiError && query.error.isForbidden) {
    return <p className="text-sm text-text-muted">Sem permissão para ver este bloco.</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        {/* Sem pré-seleção do parceiro: depende de PP-54/PP-50. */}
        <button
          type="button"
          onClick={() => navigate('/usuarios/novo')}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover sm:w-auto"
        >
          <Plus size={17} /> Novo usuário do parceiro
        </button>
      </div>
      <DataTable
        columns={columns}
        listId={LIST_IDS.partnerUsers}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        emptyMessage="Nenhum usuário encontrado."
        getRowHref={(row) => `/usuarios/${row.id}`}
      />
    </div>
  )
}
