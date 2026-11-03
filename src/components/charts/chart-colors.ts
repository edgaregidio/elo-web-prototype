/**
 * As cores dos gráficos, por PAPEL e em ordem fixa — os valores moram em
 * `index.css` (`--color-chart-*`, claro e `.dark`), e o SVG os lê por CSS var,
 * então trocar de tema não repinta nada aqui. A série N usa sempre a cor N:
 * cor segue a série, nunca a posição numa lista filtrada.
 */
export const CHART_COLORS = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
] as const

export const CHART_GRID = 'var(--color-chart-grid)'
export const CHART_TEXT = 'var(--color-text-muted)'

export function chartColor(index: number): string {
  // Mais séries que cores é erro de quem chama (agrupe em "Outros"): não gera matiz novo.
  return CHART_COLORS[Math.min(index, CHART_COLORS.length - 1)]
}
