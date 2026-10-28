import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { BarSeries } from '../../../components/charts/BarSeries'
import { PARTNERS_READ } from '../../../components/@core/nav-items'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import { getRanking } from '../../../features/reports/api/reports-api'
import { formatCell, hasField, type ReportColumn } from '../../../features/reports/report-columns'
import { ReportTable } from '../../../features/reports/ReportTable'
import type { RankingRow } from '../../../features/reports/types/reports.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { ReportState } from '../ReportState'
import { unknownName, usePartnerNames } from '../use-partner-names'
import type { ReportContext } from '../use-report-context'

const RANKING_LIMIT = 20

type Row = RankingRow & { label: string; position: number | null }

export function RankingTab({ ctx }: { ctx: ReportContext }) {
  const { can, canViewMonetaryTotals } = usePermission()
  const navigate = useNavigate()
  // Sem valor visível, ordenar por valor deixaria a lista numa ordem que a tela não explica.
  const orderBy = canViewMonetaryTotals ? 'value' : 'count'
  const params = { ...ctx.scope, orderBy, limit: RANKING_LIMIT } as const
  const query = useQuery({
    queryKey: queryKeys.reports.detail('ranking', params),
    queryFn: () => getRanking(params),
  })
  const names = usePartnerNames(ctx.scope)
  const canOpenPartner = can(PARTNERS_READ)

  return (
    <ReportState query={query} isEmpty={(data) => (data?.rows ?? []).length === 0}>
      {(data) => {
        const rows: Row[] = data.rows.map((r, i) => ({
          ...r,
          position: i + 1,
          label: names.data?.get(r.establishment) ?? unknownName('parceiro', r.establishment),
        }))
        const withValue = hasField(data.rows, 'value')
        const metric = withValue && orderBy === 'value' ? 'value' : 'count'
        const columns: ReportColumn<Row>[] = [
          { key: 'position', header: 'Posição', kind: 'int', value: (r) => r.position },
          { key: 'label', header: 'Parceiro', kind: 'text', value: (r) => r.label },
          { key: 'count', header: 'Consumidos', kind: 'int', value: (r) => r.count },
          ...(withValue
            ? [
                {
                  key: 'value',
                  header: 'Valor',
                  kind: 'brl' as const,
                  value: (r: Row) => r.value ?? null,
                },
              ]
            : []),
        ]
        return (
          <div className="flex flex-col gap-6">
            <BarSeries
              title={`Top ${rows.length} parceiros por ${metric === 'value' ? 'valor consumido' : 'consumos'}`}
              bars={rows.map((r) => ({
                label: r.label,
                value: metric === 'value' ? (r.value ?? 0) : r.count,
              }))}
              orientation="horizontal"
              format={metric === 'value' ? (v) => formatCell('brl', v) : undefined}
            />
            <ReportTable
              caption="Ranking de parceiros"
              columns={columns}
              rows={rows}
              totalRow={{
                establishment: 'total',
                position: null,
                label: `Total (top ${rows.length})`,
                count: data.totals.count,
                value: data.totals.value,
              }}
              rowKey={(r) => r.establishment}
              onRowClick={
                canOpenPartner ? (r) => navigate(`/parceiros/${r.establishment}`) : undefined
              }
              csv={{ tab: 'ranking', from: ctx.filters.from, to: ctx.filters.to }}
            />
          </div>
        )
      }}
    </ReportState>
  )
}
