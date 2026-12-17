import { Link } from 'react-router-dom'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { normalizeError } from '../../../lib/errors'
import { formatCentsBRL } from '../../../lib/format'
import { readBalance } from '../../account/account'
import { monthLabel, statementTone } from '../../partner/statements/statement-view'
import { STATEMENT_STATUS_LABELS } from '../../statements/types/statement.types'
import { useHomeFinance } from './use-home-finance'

const EXTRATOS = '/parceiro/extratos'

function RetryError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-border bg-card p-5 text-center">
      <p className="text-sm font-bold text-red-500">{normalizeError(error).message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 text-sm font-semibold text-primary cursor-pointer"
      >
        Tentar de novo
      </button>
    </div>
  )
}

/**
 * Os cards do mês no início do parceiro (PP-644): até 5 extratos recentes e o
 * saldo a receber. Valores vêm da API em centavos; um `currentBalanceCents`
 * ausente não vira `R$ 0,00` — o card de saldo simplesmente não aparece. Sem a
 * dupla de permissões não renderiza nada (nem um card de "restrito").
 */
export function MonthCards() {
  const { enabled, statements, balance } = useHomeFinance()
  if (!enabled) return null

  const items = statements.data?.items ?? []
  const current = balance.data?.currentBalanceCents
  const reading =
    typeof current === 'number' && Number.isFinite(current)
      ? readBalance(current, 'Saldo a receber')
      : null

  return (
    <section aria-labelledby="month-cards-title" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="month-cards-title"
          className="text-[11px] font-semibold uppercase tracking-wider text-text-muted"
        >
          Extratos do mês
        </h2>
        <Link to={EXTRATOS} className="text-sm font-semibold text-primary">
          Ver todos
        </Link>
      </div>

      {balance.isError ? (
        <RetryError error={balance.error} onRetry={() => void balance.refetch()} />
      ) : balance.isPending ? (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando o saldo…
        </p>
      ) : (
        reading && (
          <div
            data-slot="balance-card"
            data-credit={reading.isCredit}
            className="rounded-2xl border border-border bg-card p-5"
          >
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              {reading.label}
            </span>
            <span className="mt-1 block text-3xl font-bold tracking-tighter text-text-base">
              {reading.value}
            </span>
          </div>
        )
      )}

      {statements.isError ? (
        <RetryError error={statements.error} onRetry={() => void statements.refetch()} />
      ) : statements.isPending ? (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando os extratos…
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm font-bold text-text-muted">Nenhum extrato ainda.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                to={`${EXTRATOS}/${encodeURIComponent(item.id)}`}
                className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold capitalize text-text-base">
                    {monthLabel(item.period)}
                  </span>
                  <StatusBadge
                    tone={statementTone(item.status)}
                    label={STATEMENT_STATUS_LABELS[item.status] ?? item.status}
                  />
                </div>
                <div className="mt-auto pt-2 flex items-baseline justify-between gap-2 border-t border-border/60">
                  <span className="text-xs font-medium text-text-muted">
                    {item.consumedCount} check-ins
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-text-base">
                    {formatCentsBRL(item.totalDueCents)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
