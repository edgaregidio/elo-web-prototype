import { formatCentsBRL } from '../../../lib/format'
import type { BatchSummary } from './batch-queue-store'

interface BatchFooterProps {
  summary: BatchSummary
  /** Falta de callback (ainda sem a baixa em lote) mantém o botão desabilitado. */
  onConfirm?: () => void
  onClear: () => void
  disabled?: boolean
}

/**
 * Rodapé da fila (PP-742): a contagem aparece para todo perfil; o total só
 * quando `summary.totalCents` vem preenchido (quem tem `canViewMonthlyHistory`).
 */
export function BatchFooter({ summary, onConfirm, onClear, disabled = false }: BatchFooterProps) {
  const { count, courtesyCount, totalCents } = summary
  const empty = count === 0
  return (
    <footer className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <p className="text-sm font-semibold text-text-base" aria-live="polite">
        {count} {count === 1 ? 'voucher' : 'vouchers'}
        {courtesyCount > 0 && (
          <span className="font-medium text-text-muted">
            {' '}
            · {courtesyCount} {courtesyCount === 1 ? 'cortesia' : 'cortesias'}
          </span>
        )}
        {totalCents !== null && <span> · Total {formatCentsBRL(totalCents)}</span>}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={empty || disabled || !onConfirm}
          onClick={onConfirm}
          className="min-h-11 rounded-full bg-primary px-6 py-3 font-semibold uppercase text-white hover:bg-primary-hover disabled:opacity-45"
        >
          Confirmar {count} {count === 1 ? 'entrega' : 'entregas'}
        </button>
        <button
          type="button"
          disabled={empty || disabled}
          onClick={onClear}
          className="min-h-11 rounded-full border border-border bg-card px-6 py-3 font-semibold uppercase text-text-base hover:bg-surface disabled:opacity-45"
        >
          Limpar fila
        </button>
      </div>
    </footer>
  )
}
