/** Uma série de um gráfico com mais de uma (linha ou pilha). */
export interface ChartSeries {
  key: string
  label: string
}

/** Um ponto no eixo x (mês, faixa...) com o valor de cada série. */
export interface ChartPoint {
  label: string
  values: Record<string, number>
}

/** Uma barra (ou fatia) de uma série só. */
export interface ChartBar {
  label: string
  value: number
}

export type ValueFormatter = (value: number) => string

export const defaultFormat: ValueFormatter = (value) => value.toLocaleString('pt-BR')

export const EMPTY_CHART_TEXT = 'Sem dados no período'

/** Dimensões do `viewBox`: o SVG escala na largura do card, sem ResizeObserver. */
export const CHART_WIDTH = 640
export const CHART_HEIGHT = 240
export const CHART_MARGIN = { top: 12, right: 16, bottom: 32, left: 56 }
