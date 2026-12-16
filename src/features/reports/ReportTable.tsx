import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Download } from 'lucide-react'
import { downloadBlob } from '../../lib/download'
import { csvFilename, formatCell, toCsv, type CellValue, type ReportColumn } from './report-columns'

export interface ReportTableProps<Row> {
  caption: string
  columns: ReportColumn<Row>[]
  rows: Row[]
  /** A linha "Total" — montada dos `totals` da API sempre que a rota os manda (AC6). */
  totalRow?: Row
  rowKey: (row: Row) => string
  onRowClick?: (row: Row) => void
  /** Cabeçalhos clicáveis ordenam as linhas (o CSV segue a ordem exibida). */
  sortable?: boolean
  csv: { tab: string; from?: string; to?: string }
}

type Sort = { key: string; dir: 'asc' | 'desc' } | null

/** Vazios sempre no fim, nas duas direções (o "—" nunca sobe para o topo). */
function compare(a: CellValue, b: CellValue, dir: 'asc' | 'desc'): number {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  const order =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), 'pt-BR')
  return dir === 'asc' ? order : -order
}

/**
 * A tabela equivalente de cada gráfico (AC3) e a fonte do "Exportar CSV"
 * (AC7): o botão serializa ESTAS colunas e ESTAS linhas, na ordem exibida,
 * com o Total — nunca uma segunda montagem dos dados.
 */
export function ReportTable<Row>({
  caption,
  columns,
  rows,
  totalRow,
  rowKey,
  onRowClick,
  sortable = false,
  csv,
}: ReportTableProps<Row>) {
  const [sort, setSort] = useState<Sort>(null)
  const visibleRows = useMemo(() => {
    if (!sort) return rows
    const column = columns.find((c) => c.key === sort.key)
    if (!column) return rows
    return [...rows].sort((a, b) => compare(column.value(a), column.value(b), sort.dir))
  }, [rows, columns, sort])

  const exportCsv = () => {
    const content = toCsv(columns, visibleRows, totalRow)
    downloadBlob(
      new Blob([content], { type: 'text/csv;charset=utf-8' }),
      csvFilename(csv.tab, csv.from, csv.to),
    )
  }

  const toggleSort = (key: string) =>
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'desc' },
    )

  const alignOf = (column: ReportColumn<Row>) =>
    column.kind === 'text' ? 'text-left' : 'text-right'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={exportCsv}
          disabled={rows.length === 0}
          className="inline-flex items-center gap-2 rounded-2xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
        >
          <Download size={14} aria-hidden="true" /> Exportar CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-border/60 bg-surface">
              {columns.map((column) => {
                const active = sort?.key === column.key
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined
                    }
                    className={`p-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted ${alignOf(column)}`}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className="inline-flex items-center gap-1 uppercase cursor-pointer"
                      >
                        {column.header}
                        {active &&
                          (sort?.dir === 'asc' ? (
                            <ArrowUp size={12} aria-hidden="true" />
                          ) : (
                            <ArrowDown size={12} aria-hidden="true" />
                          ))}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`border-b border-border/40 last:border-none ${onRowClick ? 'cursor-pointer hover:bg-card/60' : ''}`}
              >
                {columns.map((column, colIndex) => (
                  <td
                    key={column.key}
                    className={`p-3 ${colIndex === 0 ? 'font-medium' : 'font-normal'} text-text-base ${alignOf(column)}`}
                  >
                    {formatCell(column.kind, column.value(row))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {totalRow && (
            <tfoot>
              <tr className="border-t border-border/70 bg-card/50">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`p-3 font-semibold text-text-base ${alignOf(column)}`}
                  >
                    {formatCell(column.kind, column.value(totalRow))}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
