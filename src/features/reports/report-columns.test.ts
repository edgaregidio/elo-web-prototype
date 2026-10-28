import { describe, expect, it } from 'vitest'
import { CSV_BOM, formatCell, toCsv, type ReportColumn } from './report-columns'

interface Row {
  name: string
  count: number
  cents?: number
  rate: number | null
}

const columns: ReportColumn<Row>[] = [
  { key: 'name', header: 'Parceiro', kind: 'text', value: (r) => r.name },
  { key: 'count', header: 'Consumidos', kind: 'int', value: (r) => r.count },
  { key: 'cents', header: 'Repasse', kind: 'brl', value: (r) => r.cents ?? null },
  { key: 'rate', header: 'Taxa de uso', kind: 'pct', value: (r) => r.rate },
]

describe('formatCell', () => {
  it('formata por tipo, em pt-BR', () => {
    expect(formatCell('int', 1234)).toBe('1.234')
    expect(formatCell('brl', 123456)).toBe('R$ 1.234,56')
    expect(formatCell('pct', 0.456)).toBe('45,6%')
    expect(formatCell('days', 2.5)).toBe('2,5')
    expect(formatCell('pct', null)).toBe('—')
  })

  it('no CSV o R$ sai sem símbolo, com vírgula decimal', () => {
    expect(formatCell('brl', 123456, 'csv')).toBe('1.234,56')
    expect(formatCell('pct', null, 'csv')).toBe('')
  })
})

describe('toCsv', () => {
  it('BOM, ";" como separador, cabeçalho pt-BR, aspas quando preciso e o Total', () => {
    const csv = toCsv(
      columns,
      [
        { name: 'Bar; "do Zé"', count: 1234, cents: 123456, rate: 0.5 },
        { name: 'Café', count: 2, cents: 50, rate: null },
      ],
      { name: 'Total', count: 1236, cents: 123506, rate: 0.49 },
    )
    expect(csv.startsWith(CSV_BOM)).toBe(true)
    expect(csv.slice(CSV_BOM.length).split('\r\n')).toEqual([
      'Parceiro;Consumidos;Repasse;Taxa de uso',
      '"Bar; ""do Zé""";1.234;1.234,56;50,0%',
      'Café;2;0,50;',
      'Total;1.236;1.235,06;49,0%',
    ])
  })

  it('texto que viraria fórmula no Excel ganha apóstrofo; número negativo não', () => {
    const csv = toCsv(columns, [{ name: '=HYPERLINK("x")', count: -1, cents: -150, rate: null }])
    expect(csv.split('\r\n')[1]).toBe('"\'=HYPERLINK(""x"")";-1;-1,50;')
  })
})
