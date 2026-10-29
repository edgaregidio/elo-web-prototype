import { useQuery } from '@tanstack/react-query'
import { StackedBar } from '../../../components/charts/StackedBar'
import { getAging } from '../../../features/reports/api/reports-api'
import { hasField, type ReportColumn } from '../../../features/reports/report-columns'
import { AGING_LABELS } from '../../../features/reports/aging-labels'
import { ReportTable } from '../../../features/reports/ReportTable'
import type { AgingRow } from '../../../features/reports/types/reports.types'
import { queryKeys } from '../../../lib/query/query-keys'
import { ReportState } from '../ReportState'
import type { ReportContext } from '../use-report-context'
import { StructureFilteredNote } from '../../../features/reports/StructureFilteredNote'

type Row = Omit<AgingRow, 'bucket'> & { bucket: string; label: string }

/**
 * Extratos não pagos por idade. A rota só aceita o parceiro: sem período e
 * sem empresa/sala. Conta recortada (PP-752): a API responde
 * `structureFiltered` e o valor é só o consumo visível, sem exceções.
 */
export function AgingTab({ ctx }: { ctx: ReportContext }) {
  const params = { establishment: ctx.scope.establishment }
  const query = useQuery({
    queryKey: queryKeys.reports.detail('aging', params),
    queryFn: () => getAging(params),
  })
  return (
    <div className="flex flex-col gap-4">
      {/* Fora do ReportState: o aviso vale também para o vazio. */}
      <StructureFilteredNote show={!query.isError && query.data?.structureFiltered} />
      <ReportState query={query} isEmpty={(data) => (data?.totals?.count ?? 0) === 0}>
        {(data) => {
          const rows: Row[] = data.rows.map((r) => ({
            ...r,
            label: AGING_LABELS[r.bucket] ?? r.bucket,
          }))
          const withValue = hasField(data.rows, 'totalDueCents')
          const columns: ReportColumn<Row>[] = [
            { key: 'label', header: 'Faixa', kind: 'text', value: (r) => r.label },
            { key: 'count', header: 'Extratos', kind: 'int', value: (r) => r.count },
            ...(withValue
              ? [
                  {
                    key: 'totalDueCents',
                    header: 'Valor',
                    kind: 'brl' as const,
                    value: (r: Row) => r.totalDueCents ?? null,
                  },
                ]
              : []),
          ]
          return (
            <div className="flex flex-col gap-6">
              <StackedBar
                title="Extratos pendentes por faixa de idade"
                stacks={[
                  {
                    label: 'Extratos',
                    values: Object.fromEntries(rows.map((r) => [r.bucket, r.count])),
                  },
                ]}
                series={rows.map((r) => ({ key: r.bucket, label: r.label }))}
              />
              <ReportTable
                caption="Pendências financeiras por faixa"
                columns={columns}
                rows={rows}
                totalRow={{ bucket: 'total', label: 'Total', ...data.totals }}
                rowKey={(r) => r.bucket}
                csv={{ tab: 'pendencias' }}
              />
            </div>
          )
        }}
      </ReportState>
    </div>
  )
}
