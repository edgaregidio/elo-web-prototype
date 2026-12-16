import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { normalizeError } from '../../lib/errors'
import { ChartEmpty } from '../../components/charts/ChartFrame'
import { ChartError } from '../../components/charts/ChartStates'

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
        <div className="h-48 animate-pulse rounded-2xl bg-surface" />
        <div className="h-24 animate-pulse rounded-2xl bg-surface" />
      </div>
    )
  }
  if (query.isError) {
    return (
      <ChartError
        message={`Não foi possível carregar o relatório. ${normalizeError(query.error).message}`}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (isEmpty(query.data)) {
    return <ChartEmpty />
  }
  return <>{children(query.data)}</>
}
