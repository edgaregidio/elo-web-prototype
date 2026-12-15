import { FileText, X } from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { formatCentsBRL } from '../../../lib/format'
import type { MonthlyStatement } from './monthly-statement'
import { QuantitativeNote } from './QuantitativeNote'

export function ConfirmPaymentModal({
  statement,
  establishmentName,
  isPending,
  onClose,
  onConfirm,
}: {
  statement: MonthlyStatement
  establishmentName: string
  isPending: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  // `onConfirmPayment` já só abre atrás de `<Can requirement="canReviewStatements">`
  // (canReviewStatements expõe totais no catálogo), mas o gate explícito evita
  // que um dia o botão mude de permissão sem levar este valor junto.
  const { canViewMonetaryTotals } = usePermission()
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FileText size={22} />
          </div>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-primary transition-colors p-2"
          >
            <X size={18} />
          </button>
        </div>

        <h3 className="text-2xl font-bold tracking-tighter text-text-base mt-5">
          Confirmar pagamento?
        </h3>
        <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
          Confirme que a GAV Resorts realizou o repasse da fatura de{' '}
          <strong className="text-text-base">{statement.month}</strong> para o estabelecimento{' '}
          <strong className="text-text-base">{establishmentName}</strong>.
        </p>

        <div className="rounded-3xl bg-page/50 border border-border/50 p-4 mt-5 space-y-3">
          <div className="flex justify-between gap-4 text-sm">
            <span className="font-bold text-text-muted">Fatura</span>
            <span className="font-semibold text-text-base">{statement.invoiceCode}</span>
          </div>
          <div className="flex justify-between gap-4 text-sm">
            <span className="font-bold text-text-muted">Brindes consumidos</span>
            <span className="text-right">
              <span className="font-semibold text-text-base">{statement.consumedGifts}</span>
              <QuantitativeNote count={statement.quantitativeCount} />
            </span>
          </div>
          <div className="flex justify-between gap-4 text-sm">
            <span className="font-bold text-text-muted">Valor</span>
            <span className="font-semibold text-primary">
              {canViewMonetaryTotals ? formatCentsBRL(statement.invoiceAmountCents) : '—'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
          <button
            onClick={onClose}
            className="cursor-pointer rounded-2xl border border-border bg-page/60 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-text-base hover:border-primary/50 transition-all"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="cursor-pointer rounded-2xl bg-primary px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-primary-hover transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? 'Processando...' : 'Confirmar pagamento'}
          </button>
        </div>
      </div>
    </div>
  )
}
