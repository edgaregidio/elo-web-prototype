import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { ListToolbar } from '../../../components/list/ListToolbar'
import { useListState } from '../../../hooks/use-list-state'
import { formatDateTime } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { listAudit, type AuditEntry, type ListAuditParams } from '../api/audit-api'
import {
  AUDIT_ENTITIES,
  AUDIT_ENTITY_SECTION,
  auditEntityRoute,
  describeAuditAction,
  describeAuditEntity,
} from '../audit-action-labels'
import { maskPayload } from '../payload-mask'
import { usePermission } from '../../auth/hooks/use-permission'
import { requirementForPath } from '../../auth/permissions/route-permissions'
import { useActorLabel } from '../use-actor-label'
import { LIST_IDS } from '../../../components/list/list-ids'

function ActorCell({ actorUserId }: { actorUserId: string | null }) {
  return <span>{useActorLabel(actorUserId)}</span>
}

function PayloadCell({ payload }: { payload: Record<string, unknown> }) {
  const masked = maskPayload(payload)
  if (Object.keys(masked).length === 0) return <span className="text-text-muted">—</span>
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-primary">Ver payload</summary>
      <pre className="mt-1 max-w-sm whitespace-pre-wrap break-all text-text-muted">
        {JSON.stringify(masked, null, 2)}
      </pre>
    </details>
  )
}

function EntityCell({ entity, entityId }: { entity: string; entityId: string }) {
  const { can } = usePermission()
  const route = auditEntityRoute(entity, entityId)
  const label = `${describeAuditEntity(entity)} · ${entityId.slice(0, 8)}`
  // Sem o requisito da página de destino, o link só levaria ao início
  // (RequirePermission) — o mesmo beco sem saída que o AC8 tirou das chamadas.
  const section = AUDIT_ENTITY_SECTION[entity]
  const requirement = section ? requirementForPath(section) : undefined
  if (!route || (requirement && !can(requirement))) return <span>{label}</span>
  return (
    <Link to={route} className="font-bold text-primary hover:underline">
      {label}
    </Link>
  )
}

/**
 * Aba Trilha de `/auditoria` (PP-108): `GET /audit` sem recorte fixo de
 * objeto, com os filtros que a API de fato aceita — `entity`/`entityId`
 * (multi no backend, usados aqui como seleção única) e `occurredFrom/To`
 * (`occurred`, um `dateRange`). **Não existe filtro por ator no backend**
 * (`AUDIT_LIST_SPEC` não declara um) — o ticket pede um campo "ator", mas
 * a API não tem como atendê-lo; ele permanece só como COLUNA.
 */
export function AuditTrailTab() {
  const list = useListState({
    filters: ['entity', 'entityId', 'occurredFrom', 'occurredTo'],
    defaultSort: '-occurredAt',
    defaultLimit: 50,
  })

  // `GET /audit` não tem busca livre — tira `search` antes de montar a
  // requisição, pra um texto digitado na caixa (que o `ListToolbar` sempre
  // mostra) nunca virar um parâmetro que a API não conhece.
  const params = useMemo(() => {
    const { search: _search, ...rest } = list.queryParams
    return rest
  }, [list.queryParams])
  const query = useQuery({
    queryKey: queryKeys.audit.list(params),
    queryFn: () => listAudit(params as ListAuditParams),
  })

  const columns = useMemo<ColumnDef<AuditEntry, unknown>[]>(
    () => [
      {
        id: 'occurredAt',
        header: 'Data/hora',
        meta: { sortKey: 'occurredAt' },
        cell: ({ row }) => (
          <span className="text-sm font-medium text-text-base">
            {formatDateTime(row.original.occurredAt)}
          </span>
        ),
      },
      {
        id: 'entity',
        header: 'Entidade',
        cell: ({ row }) => (
          <EntityCell entity={row.original.entity} entityId={row.original.entityId} />
        ),
      },
      {
        id: 'action',
        header: 'Ação',
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {describeAuditAction(row.original.action)}
          </span>
        ),
      },
      {
        id: 'actor',
        header: 'Ator',
        cell: ({ row }) => <ActorCell actorUserId={row.original.actorUserId} />,
      },
      {
        id: 'payload',
        header: 'Detalhes',
        cell: ({ row }) => <PayloadCell payload={row.original.payload} />,
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar não disponível na trilha — use os filtros."
        advancedFields={[
          {
            type: 'select',
            name: 'entity',
            label: 'Entidade',
            options: AUDIT_ENTITIES.map((entity) => ({
              value: entity,
              label: describeAuditEntity(entity),
            })),
          },
          { type: 'text', name: 'entityId', label: 'Id do objeto' },
          { type: 'date', name: 'occurredFrom', label: 'Ocorrido de' },
          { type: 'date', name: 'occurredTo', label: 'Ocorrido até' },
        ]}
      />

      <DataTable
        listId={LIST_IDS.auditTrail}
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        emptyMessage="Nenhum registro de auditoria com esses filtros."
      />
    </div>
  )
}
