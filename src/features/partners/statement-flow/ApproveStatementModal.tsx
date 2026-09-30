import { CheckCircle2, X } from 'lucide-react'
import type { MonthlyStatement } from './monthly-statement'

/** Modal de Confirmação de Aprovação de Fatura (GAV). */
export function ApproveStatementModal({
  statement,
  isPending,
  onClose,
  onConfirm,
}: {
  statement: MonthlyStatement
  isPending: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between gap-4">
          <div className="w-12 h-12 rounded-2xl bg-green-500/10 text-green-500 flex items-center justify-center shrink-0">
            <CheckCircle2 size={24} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-primary transition-colors p-2 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">
          Aprovar Fatura?
        </h3>
        <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
          Confirma a aprovação da fatura referente ao extrato de{' '}
          <strong className="text-text-base">{statement.month}</strong> ({statement.invoiceCode})? O
          status da fatura será alterado para{' '}
          <strong className="text-emerald-600 font-bold">Aprovado</strong>.
        </p>

        <div className="rounded-2xl bg-page/50 border border-border/50 p-4 mt-4">
          <div className="flex justify-between gap-4 text-sm">
            <span className="font-bold text-text-muted">Valor da Fatura:</span>
            <span className="font-black text-primary">
              {statement.invoiceAmount.toLocaleString('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              })}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:bg-page transition-all"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="cursor-pointer rounded-2xl bg-green-600 px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-green-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? 'Aprovando...' : 'Confirmar Aprovação'}
          </button>
        </div>
      </div>
    </div>
  )
}
