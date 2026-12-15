import { LIST_IDS } from '../../components/list/list-ids'
import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../../components/list/DataTable'
import { ListToolbar } from '../../components/list/ListToolbar'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { TeamRow } from '../../features/team/components/TeamRow'
import { useTeam } from '../../features/team/hooks/use-team'
import type { ListTeamParams, TeamMember } from '../../features/team/types/team.types'
import { useListState } from '../../hooks/use-list-state'

/** O debounce da busca da equipe (PP-646): 300 ms, como no app. */
const SEARCH_DEBOUNCE_MS = 300

const ACTIVE_OPTIONS = [
  { value: 'true', label: 'Ativos' },
  { value: 'false', label: 'Inativos' },
]

/**
 * `/parceiro/equipe` (PP-646): a equipe do estabelecimento, com busca,
 * filtro Ativos/Inativos e paginação feitos pelo servidor; o estado fica na URL.
 */
export function Equipe() {
  const list = useListState({
    filters: ['active'],
    filterOptions: { active: ['true', 'false'] },
    searchDebounceMs: SEARCH_DEBOUNCE_MS,
  })

  const params = useMemo<ListTeamParams>(() => {
    const { limit, offset, search, active } = list.queryParams
    return {
      limit: Number(limit),
      offset: Number(offset),
      ...(search ? { search: String(search) } : {}),
      ...(active ? { active: active === 'true' } : {}),
    }
  }, [list.queryParams])

  const query = useTeam(params)
  const filtered = Boolean(params.search) || params.active !== undefined
  // Sem estabelecimento na sessão a consulta fica desligada: `isPending` seria
  // `true` para sempre e a tabela ficaria em "Carregando".
  const noEstablishment = query.isPending && query.fetchStatus === 'idle'

  const columns = useMemo<ColumnDef<TeamMember, unknown>[]>(
    () => [
      {
        id: 'member',
        header: 'Operador',
        cell: ({ row }) => <TeamRow member={row.original} />,
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Equipe' }]}
        title="Equipe"
        subtitle="Os operadores do seu estabelecimento."
        primaryAction={
          <Link
            to="/parceiro/equipe/novo"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} aria-hidden="true" /> Novo operador
          </Link>
        }
      />
      <ListToolbar
        list={list}
        searchPlaceholder="Buscar por nome ou e-mail"
        advancedFields={[
          { type: 'select', name: 'active', label: 'Situação', options: ACTIVE_OPTIONS },
        ]}
      />
      <DataTable
        listId={LIST_IDS.partnerTeam}
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending && !noEstablishment}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        getRowHref={(row) => `/parceiro/equipe/${encodeURIComponent(row.id)}`}
        emptyMessage={
          noEstablishment
            ? 'Sua conta não está vinculada a um estabelecimento.'
            : filtered
              ? 'Nenhum operador encontrado.'
              : 'Nenhum operador cadastrado.'
        }
      />
    </div>
  )
}
