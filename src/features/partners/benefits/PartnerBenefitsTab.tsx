import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { LIST_IDS } from '../../../components/list/list-ids'
import { ListToolbar } from '../../../components/list/ListToolbar'
import { TruncatedText } from '../../../components/list/TruncatedText'
import { useListState } from '../../../hooks/use-list-state'
import { ApiError } from '../../../lib/api/api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { listBenefits, type ListBenefitsParams } from '../../benefits/api/benefits-api'
import type { Benefit } from '../../benefits/types/benefit.types'
import { formatValueOptions, valueOptionsOf } from '../../benefits/value-options'
import { QuantitativeBadge } from '../../vouchers/components/QuantitativeBadge'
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
        // Única coluna que identifica a linha nesta lista de 3 colunas (sem
        // coluna de ações) — tratada como o "essencial" desta lista, no
        // mesmo espírito do que a coluna de ações é nas demais.
        meta: { sortKey: 'name', essential: true, cardRole: 'title' },
        cell: ({ row }) => (
          <TruncatedText value={row.original.name} className="text-sm font-semibold text-text-base" />
        ),
      },
      {
        id: 'value',
        header: 'Valor',
        cell: ({ row }) => {
          // A lista de valores, não o `valueTierCents` deprecado: com vários
          // valores ele vem nulo, e o benefício não é quantitativo por isso.
          const options = valueOptionsOf(row.original)
          // O critério é o campo da API (PP-95). Só numa API anterior ao
          // PP-94, que não o envia, "sem valor nenhum" ainda vale como sinal.
          const quantitative =
            isQuantitativeBenefit(row.original) ||
            (row.original.quantitativeReference === undefined && options.length === 0)
          // Quantitativo: "—" com o selo, nunca R$. Valor oculto ao cliente
          // (PP-156): o valor continua para a central, com o selo ao lado.
          const text = quantitative || !canViewMonetaryTotals ? '—' : formatValueOptions(options)
          return (
            <span className="inline-flex flex-wrap items-center gap-2 text-sm">
              <span>{text}</span>
              {quantitative && <QuantitativeBadge />}
              {!quantitative && row.original.showsValue === false && <ValueHiddenBadge />}
            </span>
          )
        },
      },
      {
        id: 'validity',
        header: 'Validade padrão',
        // Secundária ao valor do benefício (nome/valor já bastam pra
        // triagem): some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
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
      <h3 className="text-lg font-semibold text-text-base">Benefícios ({query.data?.total ?? 0})</h3>
      <ListToolbar list={list} searchPlaceholder="Buscar benefício por nome..." />
      <DataTable
        columns={columns}
        listId={LIST_IDS.partnerBenefits}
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
