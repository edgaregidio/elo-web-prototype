import { readBalance } from '../account'
import { formatCentsBRL, formatDateTime } from '../../../lib/format'
import type { AccountSummary } from '../types/account.types'

/**
 * Um número do cabeçalho: o valor, quando a API o devolveu, e a contagem, que ela
 * SEMPRE devolve. Sem permissão monetária o valor não existe e o cartão mostra só a
 * contagem — nunca `R$ 0,00`, que seria um valor.
 */
function SummaryCard({
  label,
  value,
  count,
  hint,
}: {
  label: string
  value?: string
  count?: number
  hint?: string
}) {
  return (
    <div
      data-slot="summary-card"
      className="rounded-3xl border border-border bg-card/40 p-4 shadow-sm"
    >
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
        {label}
      </span>
      {value !== undefined && (
        <span className="mt-1 block text-xl font-semibold text-text-base">{value}</span>
      )}
      {count !== undefined && (
        <span className="block text-xs font-bold text-text-muted">{count} lançamento(s)</span>
      )}
      {hint && <span className="block text-xs font-bold text-text-muted">{hint}</span>}
    </div>
  )
}

/** Um saldo do resumo: rotulado pelo que significa, com o crédito da GAV dito como crédito. */
function BalanceCard({ label, cents }: { label: string; cents: number }) {
  const reading = readBalance(cents, label)
  return (
    <SummaryCard
      label={reading.isCredit ? reading.label : label}
      value={reading.value}
      hint={reading.isCredit ? label : undefined}
    />
  )
}

export function AccountSummaryCard({
  summary,
  hideValues = false,
}: {
  summary: AccountSummary
  /**
   * Esconde os valores mesmo que a resposta os traga — para a tela que já sabe, pela
   * sessão, que o perfil não vê dinheiro (`canViewMonthlyHistory`). Sem isto a
   * decisão é a presença de CADA chave na resposta.
   */
  hideValues?: boolean
}) {
  // Cada célula de valor só existe se a PRÓPRIA chave veio na resposta: nunca
  // `?? 0`, nunca uma célula "R$ 0,00" no lugar de um valor que não chegou.
  const value = (cents: number | undefined): number | undefined =>
    !hideValues && typeof cents === 'number' && Number.isFinite(cents) ? cents : undefined
  const current = value(summary.currentBalanceCents)
  const opening = value(summary.openingBalanceCents)
  const credits = value(summary.creditsCents)
  const debits = value(summary.debitsCents)
  const closing = value(summary.closingBalanceCents)
  const currentReading = current === undefined ? null : readBalance(current)

  return (
    <div className="flex flex-col gap-3">
      {currentReading && (
        <div
          data-slot="current-balance"
          data-credit={currentReading.isCredit}
          className={`rounded-[28px] border p-6 shadow-sm ${
            currentReading.isCredit
              ? 'border-emerald-500/60 bg-emerald-500/10'
              : 'border-border bg-card/40'
          }`}
        >
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            {currentReading.label}
          </span>
          <span className="mt-1 block text-4xl font-bold tracking-tighter text-text-base">
            {currentReading.value}
          </span>
          <span className="block text-xs font-bold text-text-muted">
            Saldo da conta inteira em {formatDateTime(summary.asOf)}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-slot="period-summary">
        {opening !== undefined && <BalanceCard label="Saldo inicial" cents={opening} />}
        <SummaryCard
          label="Entradas"
          value={credits === undefined ? undefined : formatCentsBRL(credits)}
          count={summary.creditCount}
        />
        <SummaryCard
          label="Saídas"
          value={debits === undefined ? undefined : formatCentsBRL(debits)}
          count={summary.debitCount}
        />
        {closing !== undefined && <BalanceCard label="Saldo final" cents={closing} />}
      </div>

      {summary.quantitativeCount > 0 && (
        <p className="text-sm font-bold text-text-muted">
          {/* "Cortesia" em toda a web (decisão do dono, 31/10). */}
          {summary.quantitativeCount === 1
            ? '1 cortesia neste período, contada à parte e sem valor.'
            : `${summary.quantitativeCount.toLocaleString('pt-BR')} cortesias neste período, contadas à parte e sem valor.`}
        </p>
      )}
    </div>
  )
}
