import { useQueries } from '@tanstack/react-query'
import { HandCoins, RefreshCw } from 'lucide-react'
import { listStatements } from '../../features/statements/api/statements-api'
import {
  STATEMENT_STATUS_LABELS,
  STATEMENT_STATUSES,
} from '../../features/statements/types/statement.types'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Contagens mudam devagar: voltar ao Início dentro deste intervalo reaproveita
 * o cache em vez de refazer as 8 chamadas.
 */
const STATUS_COUNT_STALE_TIME_MS = 60_000

/**
 * Bloco Financeiro do Início (PP-98): a contagem de extratos por status,
 * uma chamada `listStatements({ status, limit: 1 })` por status existente em
 * `statement.types` — só lê `total`, nunca a lista. Cada status é independente:
 * um lento mostra só o seu "—", um com falha mostra só o seu erro (com
 * "Tentar de novo" dele), e os demais aparecem assim que chegam — como os
 * grupos da busca global. TODO: uma rota de resumo por status no backend
 * trocaria as 8 chamadas por uma.
 */
export function FinanceBlock() {
  const statusQueries = useQueries({
    queries: STATEMENT_STATUSES.map((status) => ({
      queryKey: queryKeys.statements.list({ status, limit: 1 }),
      queryFn: () => listStatements({ status, limit: 1 }),
      staleTime: STATUS_COUNT_STALE_TIME_MS,
    })),
  })

  // Só 8 status fixos: recalcular a cada render é mais barato e mais simples
  // que memorizar contra um array que o próprio `useQueries` recria sempre.
  const counts = STATEMENT_STATUSES.map((status, index) => ({
    status,
    label: STATEMENT_STATUS_LABELS[status],
    query: statusQueries[index],
  }))

  // "Nenhum extrato" só quando TODOS responderam zero: com um status ainda
  // carregando ou com falha, não dá para afirmar que não há nenhum.
  const isEmpty = counts.every(({ query }) => query?.isSuccess && (query.data?.total ?? 0) === 0)

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex items-center gap-3">
        <HandCoins className="text-primary" size={20} />
        <h2 className="font-black text-lg text-text-base uppercase tracking-tighter">Financeiro</h2>
      </header>

      {isEmpty ? (
        <p className="text-sm font-bold text-text-muted">Nenhum extrato encontrado.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {counts.map(({ status, label, query }) => (
            <div key={status}>
              <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                {label}
              </dt>
              <dd className="text-xl font-black text-text-base">
                {query?.isError ? (
                  <span role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-red-500">Falha ao carregar</span>
                    <button
                      type="button"
                      aria-label={`Tentar de novo: ${label}`}
                      onClick={() => void query.refetch()}
                      className="inline-flex items-center gap-1 text-xs font-black text-primary cursor-pointer"
                    >
                      <RefreshCw size={12} aria-hidden="true" /> Tentar de novo
                    </button>
                  </span>
                ) : query?.isSuccess ? (
                  (query.data?.total ?? 0).toLocaleString('pt-BR')
                ) : (
                  <span
                    role="status"
                    aria-label={`Carregando ${label}`}
                    className="text-text-muted"
                  >
                    —
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
