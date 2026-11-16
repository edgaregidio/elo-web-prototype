import { CHART_GRID, CHART_TEXT } from './chart-colors'

const base = { stroke: CHART_GRID, tickStroke: CHART_GRID }
const label = { fill: CHART_TEXT, fontSize: 11, fontFamily: 'inherit' } as const

/**
 * Eixos recessivos: traço fino da grade, texto na tinta "muted" — nunca a cor da
 * série. O `tickLabelProps` do visx SUBSTITUI o padrão dele (inclusive o
 * `textAnchor`), então o alinhamento é declarado aqui: no eixo esquerdo o texto
 * termina no eixo ('end'); senão o rótulo nasce sobre as barras.
 */
export const axisLeftProps = {
  ...base,
  tickLabelProps: () => ({ ...label, textAnchor: 'end' as const, dx: '-0.4em', dy: '0.33em' }),
}
export const axisBottomProps = {
  ...base,
  tickLabelProps: () => ({ ...label, textAnchor: 'middle' as const, dy: '0.25em' }),
}

/** Margem esquerda que comporta o maior valor do eixo (≈ 6,5 px por caractere). */
export function valueAxisWidth(widest: string): number {
  return Math.max(44, Math.ceil(widest.length * 6.5) + 18)
}

/** Quantas marcações numéricas cabem no eixo x sem se tocarem (≈ 90 px cada). */
export function numericTicks(innerWidth: number): number {
  return Math.min(6, Math.max(2, Math.floor(innerWidth / 90)))
}

/** Largura reservada por rótulo no eixo x, em px. */
const TICK_LABEL_WIDTH = 56

/**
 * Só os rótulos que cabem: de N em N quando há mais do que a largura comporta
 * (12 meses num celular), sempre começando pelo primeiro.
 */
export function tickStep(count: number, innerWidth: number): number {
  return Math.max(1, Math.ceil((count * TICK_LABEL_WIDTH) / innerWidth))
}

export function visibleTicks(keys: string[], innerWidth: number): string[] {
  const step = tickStep(keys.length, innerWidth)
  return keys.filter((_, index) => index % step === 0)
}

/** Corta o rótulo para caber em `width` px (≈ 6 px por caractere a 11 px de fonte). */
export function fitLabel(label: string, width: number): string {
  const max = Math.max(4, Math.floor(width / 6))
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}
