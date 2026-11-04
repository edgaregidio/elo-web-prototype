import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { ListToolbar } from '../../../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../../../components/common/Combobox'
import { useListState } from '../../../hooks/use-list-state'
import { formatDateTime } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { getEstablishment, listEstablishments } from '../../establishments/api/establishments-api'
import { getVoucher, listVouchers } from '../../vouchers/api/vouchers-api'
import {
  listSecurityEvents,
  type ListSecurityEventsParams,
  type SecurityEvent,
  type SecurityEventType,
} from '../api/security-events-api'
import { LIST_IDS } from '../../../components/list/list-ids'
import { PARTNERS_READ } from '../../../components/@core/nav-items'
import { usePermission } from '../../auth/hooks/use-permission'
import { requirementForPath } from '../../auth/permissions/route-permissions'

const SECURITY_EVENT_LABELS: Record<SecurityEventType, string> = {
  DUPLICATE_USE_ATTEMPT: 'Tentativa de reuso',
  REPLAY_CONFLICT: 'Conflito de repetição',
  ATTEMPT_ON_EXPIRED: 'Tentativa em voucher expirado',
  ATTEMPT_ON_BLOCKED: 'Tentativa em voucher bloqueado',
  ATTEMPT_ON_CANCELLED: 'Tentativa em voucher cancelado',
  SIGNATURE_FAILURE: 'Assinatura inválida',
}

const SECURITY_EVENT_TYPES = Object.keys(SECURITY_EVENT_LABELS) as SecurityEventType[]

/**
 * Aba Segurança de `/auditoria` (PP-108): `GET /security-events`.
 * `SIGNATURE_FAILURE` tem destaque visual (possível fraude), conforme o
 * ticket pede.
 */
export function SecurityEventsTab() {
  const list = useListState({
    filters: ['type', 'establishmentId', 'voucherId', 'occurredFrom', 'occurredTo'],
    defaultSort: '-occurredAt',
    defaultLimit: 50,
  })

  const params = useMemo(() => {
    const { search: _search, ...rest } = list.queryParams
    return rest
  }, [list.queryParams])

  const query = useQuery({
    queryKey: queryKeys.securityEvents.list(params),
    queryFn: () => listSecurityEvents(params as ListSecurityEventsParams),
  })

  const { can } = usePermission()
  const vouchersRequirement = requirementForPath('/vouchers')
  const canOpenVouchers = vouchersRequirement ? can(vouchersRequirement) : false

  const columns = useMemo<ColumnDef<SecurityEvent, unknown>[]>(
    () => [
      {
        id: 'occurredAt',
        header: 'Data',
        meta: { sortKey: 'occurredAt' },
        cell: ({ row }) => (
          <span className="text-sm font-medium text-text-base">
            {formatDateTime(row.original.occurredAt)}
          </span>
        ),
      },
      {
        id: 'type',
        header: 'Tipo',
        cell: ({ row }) => {
          const isSignatureFailure = row.original.type === 'SIGNATURE_FAILURE'
          return (
            <span
              className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                isSignatureFailure ? 'text-red-600' : 'text-text-base'
              }`}
            >
              {isSignatureFailure && <AlertTriangle size={14} aria-hidden="true" />}
              {SECURITY_EVENT_LABELS[row.original.type] ?? row.original.type}
            </span>
          )
        },
      },
      {
        id: 'voucher',
        header: 'Voucher',
        cell: ({ row }) =>
          row.original.voucherId && canOpenVouchers ? (
            <Link
              to={`/vouchers/${row.original.voucherId}`}
              className="font-mono text-sm font-bold text-primary hover:underline"
            >
              {row.original.voucherId.slice(0, 8)}
            </Link>
          ) : row.original.voucherId ? (
            // Sem o requisito de /vouchers o link só levaria ao início.
            <span className="font-mono text-sm font-bold">
              {row.original.voucherId.slice(0, 8)}
            </span>
          ) : (
            <span className="text-text-muted">—</span>
          ),
      },
      {
        id: 'establishment',
        header: 'Estabelecimento',
        cell: ({ row }) => <EstablishmentCell establishmentId={row.original.establishmentId} />,
      },
    ],
    [canOpenVouchers],
  )

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar não disponível em Segurança — use os filtros."
        advancedFields={[
          {
            type: 'select',
            name: 'type',
            label: 'Tipo',
            options: SECURITY_EVENT_TYPES.map((type) => ({
              value: type,
              label: SECURITY_EVENT_LABELS[type],
            })),
          },
          {
            type: 'select',
            name: 'establishmentId',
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
          {
            type: 'select',
            name: 'voucherId',
            label: 'Voucher (código)',
            // `GET /vouchers` exige canReadQrCodeAndCode (PP-108 AC8).
            requires: 'canReadQrCodeAndCode',
            searchPlaceholder: 'Buscar pelo código...',
            fetchOptions: async (search: string) => {
              if (!search) return { items: [], total: 0, limit: PICKER_PAGE_SIZE, offset: 0 }
              const res = await listVouchers({ search, limit: PICKER_PAGE_SIZE })
              return {
                ...res,
                items: res.items.map((v) => ({ value: v.id, label: v.code ?? v.id.slice(0, 8) })),
              }
            },
            fetchById: async (id: string) => {
              const voucher = await getVoucher(id)
              return { value: voucher.id, label: voucher.code ?? voucher.id.slice(0, 8) }
            },
          },
          { type: 'date', name: 'occurredFrom', label: 'Ocorrido de' },
          { type: 'date', name: 'occurredTo', label: 'Ocorrido até' },
        ]}
      />

      <DataTable
        listId={LIST_IDS.securityEvents}
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        emptyMessage="Nenhum evento de segurança com esses filtros."
      />
    </div>
  )
}

function EstablishmentCell({ establishmentId }: { establishmentId: string | null }) {
  // Sem as flags de leitura de estabelecimento, o id curto basta: a busca
  // do nome daria 403 (PP-108 AC8).
  const { can } = usePermission()
  const canReadEstablishments = can(PARTNERS_READ)
  const query = useQuery({
    // A chave do app inteiro: aproveita o cache e acompanha a invalidação
    // de `establishments.all` (um parceiro renomeado não fica velho aqui).
    queryKey: queryKeys.establishments.detail(establishmentId ?? ''),
    queryFn: () => getEstablishment(establishmentId!),
    enabled: establishmentId !== null && canReadEstablishments,
    // Um GET por linha: sem staleTime, cada troca de página/aba refaria todos.
    staleTime: 5 * 60_000,
  })
  if (!establishmentId) return <span className="text-text-muted">—</span>
  return <span>{query.data?.name ?? establishmentId.slice(0, 8)}</span>
}
