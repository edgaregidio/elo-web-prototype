import { useQuery } from '@tanstack/react-query'
import { BarSeries } from '../../../components/charts/BarSeries'
import { getByBenefit } from '../../../features/reports/api/reports-api'
import type { ReportColumn } from '../../../features/reports/report-columns'
import { ReportTable } from '../../../features/reports/ReportTable'
import type { ByBenefitRow } from '../../../features/reports/types/reports.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { ReportState } from '../ReportState'
import type { ReportContext } from '../use-report-context'

const COLUMNS: ReportColumn<ByBenefitRow>[] = [
  { key: 'benefitName', header: 'Tipo de brinde', kind: 'text', value: (r) => r.benefitName },
  { key: 'issued', header: 'Emitidos', kind: 'int', value: (r) => r.issued },
  { key: 'consumed', header: 'Consumidos', kind: 'int', value: (r) => r.consumed },
  {
    key: 'quantitativeCount',
    header: 'Quantitativos',
    kind: 'int',
    value: (r) => r.quantitativeCount,
  },
]

export function ByBenefitTab({ ctx }: { ctx: ReportContext }) {
  const query = useQuery({
    queryKey: queryKeys.reports.detail('by-benefit', ctx.scope as Record<string, unknown>),
    queryFn: () => getByBenefit(ctx.scope),
  })
  return (
    <ReportState query={query} isEmpty={(data) => (data?.rows ?? []).length === 0}>
      {(data) => (
        <div className="flex flex-col gap-6">
          {/* AC3: toda aba tem gráfico + tabela equivalente + CSV. */}
          <BarSeries
            title="Vouchers emitidos por tipo de brinde"
            orientation="horizontal"
            bars={data.rows.map((r) => ({ label: r.benefitName, value: r.issued }))}
          />
          <ReportTable
            caption="Vouchers por tipo de brinde"
            columns={COLUMNS}
            rows={data.rows}
            totalRow={{ benefitId: 'total', benefitName: 'Total', ...data.totals }}
            rowKey={(r) => r.benefitId}
            sortable
            csv={{ tab: 'por-brinde', from: ctx.filters.from, to: ctx.filters.to }}
          />
        </div>
      )}
    </ReportState>
  )
}
