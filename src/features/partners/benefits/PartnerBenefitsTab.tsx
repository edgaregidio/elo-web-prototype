import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { ListToolbar } from '../../../components/list/ListToolbar'
import { useListState } from '../../../hooks/use-list-state'
import { ApiError } from '../../../lib/api/api-error'
import { formatCentsBRL } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { listBenefits, type ListBenefitsParams } from '../../benefits/api/benefits-api'
import type { Benefit } from '../../benefits/types/benefit.types'
import { ValueHiddenBadge } from '../../vouchers/components/ValueHiddenBadge'
import { isQuantitativeBenefit } from '../../vouchers/voucher-value'

export function PartnerBenefitsTab({ partnerId }: { partnerId: string }) {
  const { canViewMonetaryTotals } = usePermission()
  const list = useListState({ filters: [], defaultSort: 'name', persist: false })

  const params = { ...list.queryParams, establishment: partnerId } as ListBenefitsParams
  const query = useQuery({
    queryKey: queryKeys.benefits.list(params as Record<string, unknown>),
    queryFn: () => listBenefits(params),
  })

  const columns = useMemo<ColumnDef<Benefit, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Nome',
        meta: { sortKey: 'name' },
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">{row.original.name}</span>
        ),
      },
      {
        id: 'value',
        header: 'Valor',
        cell: ({ row }) => {
          const cents = row.original.valueTierCents
          // Sem valor próprio não há quantia a mostrar; nunca formatar como R$.
          const quantitative = isQuantitativeBenefit(row.original) || cents == null
          const text = quantitative
            ? 'Referência quantitativa'
            : canViewMonetaryTotals
              ? formatCentsBRL(cents)
              : '—'
          // Valor oculto ao cliente (PP-156): o valor continua para a central,
          // com o selo ao lado. Quantitativo não tem valor a ocultar.
          return (
            <span className="inline-flex flex-wrap items-center gap-2 text-sm">
              <span>{text}</span>
              {!quantitative && row.original.showsValue === false && <ValueHiddenBadge />}
            </span>
          )
        },
      },
      {
        id: 'validity',
        header: 'Validade padrão',
        cell: ({ row }) => {
          const days = row.original.defaultValidityDays
          return (
            <span className="text-sm text-text-muted">
              {days == null ? '—' : `${days} ${days === 1 ? 'dia' : 'dias'}`}
            </span>
          )
        },
      },
    ],
    [canViewMonetaryTotals],
  )

  if (query.error instanceof ApiError && query.error.isForbidden) {
    return <p className="text-sm text-text-muted">Sem permissão para ver este bloco.</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-lg font-black text-text-base">Benefícios ({query.data?.total ?? 0})</h3>
      <ListToolbar list={list} searchPlaceholder="Buscar benefício por nome..." />
      <DataTable
        columns={columns}
        data={query.data?.items ?? []}
        total={query.data?.total ?? 0}
        list={list}
        isPending={query.isPending}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        emptyMessage="Nenhum benefício encontrado."
      />
    </div>
  )
}
