import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import type { UseQueryResult } from '@tanstack/react-query'
import { normalizeError } from '../../lib/errors'
import { EMPTY_CHART_TEXT } from '../../components/charts/chart-types'

/**
 * Os três estados de toda aba: carregando (esqueleto), erro com "Tentar de
 * novo" (com a mensagem da API — ex.: o 400 de intervalo grande demais do
 * Uso) e vazio ("Sem dados no período"). Nunca um dado inventado.
 */
export function ReportState<T>({
  query,
  isEmpty,
  children,
}: {
  query: UseQueryResult<T>
  isEmpty: (data: T) => boolean
  children: (data: T) => ReactNode
}) {
  if (query.isPending) {
    return (
      <div role="status" aria-label="Carregando relatório" className="flex flex-col gap-3">
        <div className="h-48 animate-pulse rounded-2xl bg-page/60" />
        <div className="h-24 animate-pulse rounded-2xl bg-page/60" />
      </div>
    )
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-bold text-red-500">
          Não foi possível carregar o relatório. {normalizeError(query.error).message}
        </span>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary cursor-pointer"
        >
          <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
        </button>
      </div>
    )
  }
  if (isEmpty(query.data)) {
    return <p className="py-8 text-center text-sm font-bold text-text-muted">{EMPTY_CHART_TEXT}</p>
  }
  return <>{children(query.data)}</>
}
