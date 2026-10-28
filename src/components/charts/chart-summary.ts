import {
  defaultFormat,
  type ChartBar,
  type ChartPoint,
  type ChartSeries,
  type ValueFormatter,
} from './chart-types'

/**
 * O resumo textual de cada gráfico (o `aria-label` do `role="img"`), gerado
 * dos MESMOS dados que desenham as marcas — nunca escrito à mão, para não
 * descrever um gráfico que não é o da tela (AC3).
 */
function extreme<T>(items: T[], value: (item: T) => number, pick: 'max' | 'min'): T {
  return items.reduce((best, item) =>
    pick === 'max'
      ? value(item) > value(best)
        ? item
        : best
      : value(item) < value(best)
        ? item
        : best,
  )
}

export function summarizeSeries(
  title: string,
  points: ChartPoint[],
  series: ChartSeries[],
  format: ValueFormatter = defaultFormat,
): string {
  if (points.length === 0) return `${title}: sem dados no período.`
  const range =
    points.length === 1
      ? `${points[0].label}`
      : `de ${points[0].label} a ${points[points.length - 1].label}`
  const parts = series.map((s) => {
    const total = points.reduce((sum, p) => sum + (p.values[s.key] ?? 0), 0)
    const peak = extreme(points, (p) => p.values[s.key] ?? 0, 'max')
    return `${s.label}: total ${format(total)}, maior ${format(peak.values[s.key] ?? 0)} em ${peak.label}`
  })
  return `${title}, ${range}. ${parts.join('; ')}.`
}

export function summarizeBars(
  title: string,
  bars: ChartBar[],
  format: ValueFormatter = defaultFormat,
): string {
  if (bars.length === 0) return `${title}: sem dados no período.`
  const max = extreme(bars, (b) => b.value, 'max')
  if (bars.length === 1) return `${title}: ${max.label}, ${format(max.value)}.`
  const min = extreme(bars, (b) => b.value, 'min')
  return `${title}: ${bars.length} itens. Maior: ${max.label}, ${format(max.value)}. Menor: ${min.label}, ${format(min.value)}.`
}
