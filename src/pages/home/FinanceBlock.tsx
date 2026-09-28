import { useQueries } from '@tanstack/react-query'
import { HandCoins, RefreshCw } from 'lucide-react'
import { listStatements } from '../../features/statements/api/statements-api'
import { STATEMENT_STATUS_LABELS, STATEMENT_STATUSES } from '../../features/statements/types/statement.types'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Bloco Financeiro do Início (PP-98): a contagem de extratos por status,
 * uma chamada `listStatements({ status, limit: 1 })` por status existente em
 * `statement.types` — só lê `total`, nunca a lista.
 */
export function FinanceBlock() {
  const statusQueries = useQueries({
    queries: STATEMENT_STATUSES.map((status) => ({
      queryKey: queryKeys.statements.list({ status, limit: 1 }),
      queryFn: () => listStatements({ status, limit: 1 }),
    })),
  })

  const isPending = statusQueries.some((query) => query.isPending)
  const isError = statusQueries.some((query) => query.isError)

  const refetchAll = () => {
    statusQueries.forEach((query) => void query.refetch())
  }

  // Só 8 status fixos: recalcular a cada render é mais barato e mais simples
  // que memorizar contra um array que o próprio `useQueries` recria sempre.
  const counts = STATEMENT_STATUSES.map((status, index) => ({
    status,
    label: STATEMENT_STATUS_LABELS[status],
    total: statusQueries[index]?.data?.total ?? 0,
  }))

  const isEmpty = !isPending && !isError && counts.every((count) => count.total === 0)

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex items-center gap-3">
        <HandCoins className="text-primary" size={20} />
        <h2 className="font-black text-lg text-text-base uppercase tracking-tighter">Financeiro</h2>
      </header>

      {isPending && (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando extratos...
        </p>
      )}

      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-red-500">
            Não foi possível carregar os extratos.
          </span>
          <button
            type="button"
            onClick={refetchAll}
            className="inline-flex items-center gap-1 text-sm font-black text-primary cursor-pointer"
          >
            <RefreshCw size={14} /> Tentar de novo
          </button>
        </div>
      )}

      {!isPending && !isError && isEmpty && (
        <p className="text-sm font-bold text-text-muted">Nenhum extrato encontrado.</p>
      )}

      {!isPending && !isError && !isEmpty && (
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {counts.map((count) => (
            <div key={count.status}>
              <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                {count.label}
              </dt>
              <dd className="text-xl font-black text-text-base">
                {count.total.toLocaleString('pt-BR')}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
