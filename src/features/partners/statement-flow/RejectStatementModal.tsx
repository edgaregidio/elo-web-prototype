import { Ban, X } from 'lucide-react'
import { RejectionReasonField } from '../../statements/components/RejectionReasonField'
import { isRejectionReasonSendable } from '../../statements/rejection-reason'

/**
 * Modal de Rejeição de Fatura (GAV): o motivo é obrigatório e tem o limite da
 * API (PP-471, `STATEMENT_REJECTION_REASON_MAX_LENGTH`).
 */
export function RejectStatementModal({
  reason,
  isPending,
  onReasonChange,
  onClose,
  onConfirm,
}: {
  reason: string
  isPending: boolean
  onReasonChange: (reason: string) => void
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between gap-4">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
            <Ban size={22} />
          </div>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-primary transition-colors p-2"
          >
            <X size={18} />
          </button>
        </div>

        <h3 className="text-2xl font-bold tracking-tighter text-text-base mt-5">
          Rejeitar Fatura?
        </h3>
        <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
          Informe o motivo da rejeição. A fatura retornará para o status{' '}
          <strong className="text-text-base">REJECTED</strong> para que o parceiro possa reenviar o
          documento corrigido.
        </p>

        <div className="mt-4">
          <RejectionReasonField
            value={reason}
            onChange={onReasonChange}
            label="Motivo da Rejeição (obrigatório)"
            labelClassName="mb-1 block text-xs font-semibold uppercase text-text-muted"
            placeholder="Ex: Nota fiscal ilegível — reenvie o documento digitalizado."
            textareaClassName="w-full rounded-2xl border border-border bg-surface p-4 text-sm text-text-base outline-none focus:border-primary transition-all resize-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-2xl border border-border px-5 py-3 text-xs font-semibold uppercase tracking-wider text-text-base hover:bg-surface transition-all"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!isRejectionReasonSendable(reason) || isPending}
            onClick={onConfirm}
            className="cursor-pointer rounded-2xl bg-red-600 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-red-700 transition-all disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isPending ? 'Enviando...' : 'Rejeitar Fatura'}
          </button>
        </div>
      </div>
    </div>
  )
}
