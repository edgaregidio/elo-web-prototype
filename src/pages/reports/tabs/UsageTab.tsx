import { useQuery } from '@tanstack/react-query'
import { BarSeries } from '../../../components/charts/BarSeries'
import { Donut } from '../../../components/charts/Donut'
import { getUsage } from '../../../features/reports/api/reports-api'
import { formatCell, type ReportColumn } from '../../../features/reports/report-columns'
import { ReportTable } from '../../../features/reports/ReportTable'
import type { UsageGroupBy, UsageRow } from '../../../features/reports/types/reports.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { GROUP_PARAM, monthLabel } from '../report-filters'
import { ReportState } from '../ReportState'
import { GroupToggle } from '../GroupToggle'
import { unknownName } from '../use-partner-names'
import { useUnitNames } from '../use-unit-names'
import type { ReportContext } from '../use-report-context'

type Row = UsageRow & { label: string }

const pct = (fraction: number) => formatCell('pct', fraction)

export function UsageTab({ ctx }: { ctx: ReportContext }) {
  const groupBy: UsageGroupBy = ctx.filters.group === 'sala' ? 'salesUnit' : 'period'
  const params = { from: ctx.filters.from, to: ctx.filters.to, groupBy }
  const query = useQuery({
    queryKey: queryKeys.reports.detail('usage', params),
    queryFn: () => getUsage(params),
  })
  const unitNames = useUnitNames(groupBy === 'salesUnit')
  // `none` é o grupo da API para voucher sem sala (PJ), não um id.
  const unitName = (id: string) =>
    id === 'none' ? 'Sem sala (PJ)' : (unitNames.get(id) ?? unknownName('sala', id))

  return (
    <div className="flex flex-col gap-4">
      <GroupToggle
        label="Agrupar por"
        value={groupBy === 'salesUnit' ? 'sala' : 'mes'}
        options={[
          { value: 'mes', label: 'Mês' },
          { value: 'sala', label: 'Sala' },
        ]}
        onChange={(v) => ctx.setParam(GROUP_PARAM, v === 'mes' ? null : v)}
      />
      <ReportState query={query} isEmpty={(data) => (data?.rows ?? []).length === 0}>
        {(data) => {
          const rows: Row[] = data.rows.map((r) => ({
            ...r,
            label: groupBy === 'period' ? monthLabel(r.groupKey) : unitName(r.groupKey),
          }))
          const columns: ReportColumn<Row>[] = [
            {
              key: 'label',
              header: groupBy === 'period' ? 'Mês' : 'Sala',
              kind: 'text',
              value: (r) => r.label,
            },
            { key: 'usageRate', header: 'Taxa de uso', kind: 'pct', value: (r) => r.usageRate },
            {
              key: 'medianDaysToUse',
              header: 'Mediana até o uso (dias)',
              kind: 'days',
              value: (r) => r.medianDaysToUse,
            },
            {
              key: 'p90DaysToUse',
              header: 'P90 até o uso (dias)',
              kind: 'days',
              value: (r) => r.p90DaysToUse,
            },
          ]
          const total = data.totals.usageRate
          return (
            <div className="flex flex-col gap-6">
              <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
                <BarSeries
                  title={`Taxa de uso por ${groupBy === 'period' ? 'mês' : 'sala'}`}
                  bars={rows
                    .filter((r) => r.usageRate !== null)
                    .map((r) => ({ label: r.label, value: r.usageRate as number }))}
                  format={pct}
                />
                {/* A taxa é consumo NO intervalo / emissão NO intervalo: passa de
                    100% quando entram consumos de vouchers emitidos antes. Aí
                    "usados × não usados" não existe, e a rosca mentiria. */}
                {total !== null && total > 1 && (
                  <p className="text-xs font-bold text-text-muted">
                    A taxa passa de 100%: o consumo do intervalo inclui vouchers emitidos antes do
                    intervalo.
                  </p>
                )}
                {total !== null && total <= 1 && (
                  <Donut
                    title="Uso no intervalo"
                    slices={[
                      { label: 'Usados', value: total },
                      { label: 'Não usados', value: Math.max(0, 1 - total) },
                    ]}
                    format={pct}
                  />
                )}
              </div>
              <ReportTable
                caption="Taxa de uso e tempo até o uso"
                columns={columns}
                rows={rows}
                totalRow={{ ...data.totals, groupKey: 'total', label: 'Total' }}
                rowKey={(r) => r.groupKey}
                csv={{ tab: 'uso', from: ctx.filters.from, to: ctx.filters.to }}
              />
            </div>
          )
        }}
      </ReportState>
    </div>
  )
}
