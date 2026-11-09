import { useQuery } from '@tanstack/react-query'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import { hasDashboardValueAccess } from '../../../features/dashboard/dashboard-value-access'
import { LineSeries } from '../../../components/charts/LineSeries'
import { getDashboardSeries } from '../../../features/reports/api/reports-api'
import type { ReportColumn } from '../../../features/reports/report-columns'
import { ReportTable } from '../../../features/reports/ReportTable'
import { queryKeys } from '../../../lib/query/query-keys'
import { monthLabel } from '../report-filters'
import { ReportState } from '../ReportState'
import type { ReportContext } from '../use-report-context'

const SERIES = [
  { key: 'issued', label: 'Emitidos' },
  { key: 'consumed', label: 'Consumidos' },
  { key: 'expired', label: 'Vencidos' },
]

import { seriesHasValue, summarizeSeriesRows, type SeriesRow as Row } from './series-total'

export function OverviewTab({ ctx }: { ctx: ReportContext }) {
  // PP-829: a mesma regra da API (PP-773) — contra uma API anterior, que ainda
  // manda `consumedValueCents`, quem não tem acesso também não vê o valor.
  const { can, isCentral } = usePermission()
  const valueAccess = hasDashboardValueAccess(can, isCentral)
  const query = useQuery({
    queryKey: queryKeys.dashboard.series(ctx.scope as Record<string, unknown>),
    queryFn: () => getDashboardSeries(ctx.scope),
  })

  return (
    <ReportState query={query} isEmpty={(points) => points.length === 0}>
      {(points) => {
        const rows: Row[] = points.map((p) => ({ ...p, label: monthLabel(p.period) }))
        const hasValue = valueAccess && seriesHasValue(points)
        const columns: ReportColumn<Row>[] = [
          { key: 'label', header: 'Mês', kind: 'text', value: (r) => r.label },
          { key: 'issued', header: 'Emitidos', kind: 'int', value: (r) => r.issued },
          { key: 'consumed', header: 'Consumidos', kind: 'int', value: (r) => r.consumed },
          {
            key: 'quantitativeCount',
            header: 'Cortesias',
            kind: 'int',
            value: (r) => r.quantitativeCount,
          },
          { key: 'expired', header: 'Vencidos', kind: 'int', value: (r) => r.expired },
          ...(hasValue
            ? [
                {
                  key: 'consumedValueCents',
                  header: 'Valor consumido',
                  kind: 'brl' as const,
                  value: (r: Row) => r.consumedValueCents ?? null,
                },
              ]
            : []),
        ]
        return (
          <div className="flex flex-col gap-6">
            <LineSeries
              title="Vouchers emitidos, consumidos e vencidos por mês"
              points={rows.map((r) => ({
                label: r.label,
                values: { issued: r.issued, consumed: r.consumed, expired: r.expired },
              }))}
              series={SERIES}
            />
            <ReportTable
              caption="Vouchers por mês"
              columns={columns}
              rows={rows}
              totalRow={summarizeSeriesRows(points)}
              rowKey={(r) => r.period}
              csv={{ tab: 'visao-geral', from: ctx.filters.from, to: ctx.filters.to }}
            />
          </div>
        )
      }}
    </ReportState>
  )
}
