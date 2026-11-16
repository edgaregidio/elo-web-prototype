import { CHART_GRID, CHART_TEXT } from './chart-colors'

/** Eixos recessivos: traço fino da grade, texto na tinta "muted" — nunca a cor da série. */
export const axisProps = {
  stroke: CHART_GRID,
  tickStroke: CHART_GRID,
  tickLabelProps: () => ({ fill: CHART_TEXT, fontSize: 11, fontFamily: 'inherit' }),
}

/** Largura reservada por rótulo no eixo x, em px. */
const TICK_LABEL_WIDTH = 56

/**
 * Só os rótulos que cabem: de N em N quando há mais do que a largura comporta
 * (12 meses num celular), sempre começando pelo primeiro.
 */
export function visibleTicks(keys: string[], innerWidth: number): string[] {
  const step = Math.max(1, Math.ceil((keys.length * TICK_LABEL_WIDTH) / innerWidth))
  return keys.filter((_, index) => index % step === 0)
}

/** Corta o rótulo para caber em `width` px (≈ 6 px por caractere a 11 px de fonte). */
export function fitLabel(label: string, width: number): string {
  const max = Math.max(4, Math.floor(width / 6))
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}
