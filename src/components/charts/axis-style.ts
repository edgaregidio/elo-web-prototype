import { CHART_GRID, CHART_TEXT } from './chart-colors'

/** Eixos recessivos: traço fino da grade, texto na tinta "muted" — nunca a cor da série. */
export const axisProps = {
  stroke: CHART_GRID,
  tickStroke: CHART_GRID,
  tickLabelProps: () => ({ fill: CHART_TEXT, fontSize: 11, fontFamily: 'inherit' }),
}
