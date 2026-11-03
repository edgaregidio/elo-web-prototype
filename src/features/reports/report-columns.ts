import { formatCentsBRL } from '../../lib/format'

/**
 * As colunas de uma tabela de relatório — a MESMA lista desenha a tabela e
 * gera o CSV (AC7: "exatamente as linhas da tabela exibida"). Uma coluna em
 * R$ só existe quando o campo veio na resposta (ver `hasField`).
 */
export type ColumnKind = 'text' | 'int' | 'brl' | 'pct' | 'days'

export type CellValue = string | number | null

export interface ReportColumn<Row> {
  key: string
  header: string
  kind: ColumnKind
  value: (row: Row) => CellValue
}

export const CSV_BOM = '﻿'
const EMPTY_CELL = '—'

/**
 * Uma célula como texto. `pct` recebe fração (0–1), como a API manda.
 * No CSV: R$ sem símbolo (o Excel pt-BR lê `1.234,56` como número) e vazio
 * em vez de "—".
 */
export function formatCell(
  kind: ColumnKind,
  value: CellValue,
  target: 'screen' | 'csv' = 'screen',
): string {
  if (value === null || value === undefined || value === '')
    return target === 'csv' ? '' : EMPTY_CELL
  if (typeof value === 'string') return value
  switch (kind) {
    case 'brl':
      return target === 'csv'
        ? (value / 100).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : formatCentsBRL(value).replace(/\s/g, ' ')
    case 'pct':
      return `${(value * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
    case 'days':
      return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
    case 'int':
    case 'text':
    default:
      return value.toLocaleString('pt-BR')
  }
}

function csvEscape(cell: string): string {
  return /[";\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
}

/**
 * Texto que o Excel leria como fórmula (`=`, `+`, `-`, `@`, tab, CR no
 * início) ganha um apóstrofo: nome de parceiro ou brinde vem do TSE e não
 * pode virar fórmula no arquivo de quem o abre (CSV injection).
 */
function neutralizeFormula(cell: string): string {
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell
}

/** O CSV da tabela: BOM UTF-8, `;`, CRLF, uma linha por linha exibida e o Total (se houver). */
export function toCsv<Row>(columns: ReportColumn<Row>[], rows: Row[], totalRow?: Row): string {
  const lines = [columns.map((c) => csvEscape(c.header)).join(';')]
  for (const row of totalRow ? [...rows, totalRow] : rows) {
    lines.push(
      columns
        .map((c) => {
          const cell = formatCell(c.kind, c.value(row), 'csv')
          return csvEscape(c.kind === 'text' ? neutralizeFormula(cell) : cell)
        })
        .join(';'),
    )
  }
  return CSV_BOM + lines.join('\r\n')
}

/** O campo veio na resposta? (a API OMITE os de R$ sem acesso detalhado — nunca manda 0). */
export function hasField<T extends object>(items: T[], field: keyof T): boolean {
  return items.some((item) => field in item && item[field] !== undefined)
}

/** `relatorio-<aba>-<de>_<ate>.csv`. */
export function csvFilename(tab: string, from?: string, to?: string): string {
  return from && to ? `relatorio-${tab}-${from}_${to}.csv` : `relatorio-${tab}.csv`
}
