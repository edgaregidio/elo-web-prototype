import { RefreshCw } from 'lucide-react'
import { CHART_HEIGHT, CHART_WIDTH } from './chart-types'

/**
 * Carregamento, erro e vazio dos gráficos (`ChartEmpty` mora em `ChartFrame`).
 * O esqueleto guarda a proporção do gráfico, então a tela não pula quando o
 * dado chega; o erro sempre oferece "Tentar de novo".
 */
export function ChartLoading({
  height = CHART_HEIGHT,
  label = 'Carregando gráfico',
}: {
  height?: number
  label?: string
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="w-full animate-pulse rounded-2xl bg-surface/60"
      style={{ aspectRatio: `${CHART_WIDTH} / ${height}` }}
    />
  )
}

export function ChartError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
      <span className="text-sm font-bold text-red-500">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 rounded text-sm font-black text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
      </button>
    </div>
  )
}
