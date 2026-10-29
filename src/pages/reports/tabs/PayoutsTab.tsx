import { useQuery } from '@tanstack/react-query'
import { BarSeries } from '../../../components/charts/BarSeries'
import { useWorkContext } from '../../../features/context/use-work-context'
import { getPayouts } from '../../../features/reports/api/reports-api'
import { formatCell, hasField, type ReportColumn } from '../../../features/reports/report-columns'
import { ReportTable } from '../../../features/reports/ReportTable'
import type { PayoutsRow } from '../../../features/reports/types/reports.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { GROUP_PARAM } from '../report-filters'
import { PARTNER_GROUP_STRUCTURE_NOTE, payoutsRequest } from './payouts-request'
import { StructureFilteredNote } from '../../../features/reports/StructureFilteredNote'
import { GroupToggle } from '../GroupToggle'
import { ReportState } from '../ReportState'
import { unknownName, usePartnerNames } from '../use-partner-names'
import type { ReportContext } from '../use-report-context'

type Row = PayoutsRow & { label: string }

const brl = (cents: number) => formatCell('brl', cents)

export function PayoutsTab({ ctx }: { ctx: ReportContext }) {
  const { companies } = useWorkContext()
  const { params, groupBy, structureInScope } = payoutsRequest(ctx)
  const query = useQuery({
    queryKey: queryKeys.reports.detail('payouts', params as Record<string, unknown>),
    queryFn: () => getPayouts(params),
  })
  // Os nomes do mesmo recorte que a rota recebeu (por parceiro, sem estrutura).
  // Por empresa os nomes vêm do contexto: o summary do intervalo nem é pedido.
  const names = usePartnerNames(params, groupBy === 'establishment')
  const nameOf = (id: string) =>
    groupBy === 'company'
      ? (companies.find((c) => c.id === id)?.name ?? unknownName('empresa', id))
      : (names.data?.get(id) ?? unknownName('parceiro', id))

  return (
    <div className="flex flex-col gap-4">
      <GroupToggle
        label="Agrupar por"
        value={groupBy === 'company' ? 'empresa' : 'parceiro'}
        options={[
          { value: 'parceiro', label: 'Parceiro' },
          { value: 'empresa', label: 'Empresa' },
        ]}
        onChange={(v) => ctx.setParam(GROUP_PARAM, v)}
      />
      {groupBy === 'establishment' && structureInScope && (
        <p className="text-xs font-bold text-text-muted">{PARTNER_GROUP_STRUCTURE_NOTE}</p>
      )}
      {groupBy === 'establishment' && (
        <StructureFilteredNote show={!query.isError && query.data?.structureFiltered} />
      )}
      <ReportState query={query} isEmpty={(data) => (data?.rows ?? []).length === 0}>
        {(data) => {
          const rows: Row[] = data.rows.map((r) => ({ ...r, label: nameOf(r.groupKey) }))
          const withValue = hasField(data.rows, 'totalDueCents')
          const columns: ReportColumn<Row>[] = [
            {
              key: 'label',
              header: groupBy === 'company' ? 'Empresa' : 'Parceiro',
              kind: 'text',
              value: (r) => r.label,
            },
            ...(withValue
              ? [
                  {
                    key: 'totalDueCents',
                    header: 'Repasse',
                    kind: 'brl' as const,
                    value: (r: Row) => r.totalDueCents ?? null,
                  },
                ]
              : []),
          ]
          return (
            <div className="flex flex-col gap-6">
              {withValue && (
                <BarSeries
                  title={`Repasse por ${groupBy === 'company' ? 'empresa' : 'parceiro'}`}
                  bars={rows.map((r) => ({ label: r.label, value: r.totalDueCents ?? 0 }))}
                  orientation="horizontal"
                  format={brl}
                />
              )}
              <ReportTable
                caption="Repasse"
                columns={columns}
                rows={rows}
                totalRow={
                  withValue
                    ? {
                        groupKey: 'total',
                        label: 'Total',
                        totalDueCents: data.totals.totalDueCents,
                      }
                    : undefined
                }
                rowKey={(r) => r.groupKey}
                sortable
                csv={{ tab: 'repasse', from: ctx.filters.from, to: ctx.filters.to }}
              />
            </div>
          )
        }}
      </ReportState>
    </div>
  )
}
