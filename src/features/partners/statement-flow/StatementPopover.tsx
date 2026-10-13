import { Ban, Check, CheckCircle2, Clock, FileCheck, FileUp, Play, X } from 'lucide-react'
import { Can } from '../../auth/components/Can'
import { usePermission } from '../../auth/hooks/use-permission'
import { StatementInvoicePanel } from '../../statements/components/StatementInvoicePanel'
import { attachmentAvailability } from '../../statements/statement-mappers'
import type { StatementDetail } from '../../statements/types/statement.types'
import { formatCentsBRL } from '../../../lib/format'
import { InvoiceStatus } from './InvoiceStatus'
import type { MonthlyStatement } from './monthly-statement'
import { QuantitativeNote } from './QuantitativeNote'

/** Popover / Modal de Gestão da Fatura e Ciclo de Vida. */
export function StatementPopover({
  statement: activeStatementDetail,
  establishmentName,
  isPending,
  onClose,
  onInvoiceChanged,
  onInvoiceModalOpenChange,
  onStartReview,
  onApprove,
  onReject,
  onConfirmPayment,
}: {
  statement: MonthlyStatement
  /** Só para o nome do arquivo da NF baixado (`NF-<parceiro>-<período>`). */
  establishmentName?: string
  isPending: boolean
  onClose: () => void
  /** Resposta de uma ação da NF (enviar/excluir/substituir), já com o extrato atualizado. */
  onInvoiceChanged: (detail: StatementDetail) => void
  /** Se um modal interno do painel da NF está aberto (ver `StatementInvoicePanel`). */
  onInvoiceModalOpenChange: (open: boolean) => void
  onStartReview: () => void | Promise<void>
  onApprove: () => void
  onReject: () => void
  onConfirmPayment: () => void
}) {
  const { canViewMonetaryTotals } = usePermission()
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-lg bg-card border border-border/80 rounded-3xl p-6 sm:p-7 shadow-2xl overflow-y-auto max-h-[90vh] flex flex-col justify-between animate-in zoom-in-95 duration-200">
        <div>
          {/* Header do Popover */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border/60">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
                  {activeStatementDetail.invoiceCode}
                </span>
                <InvoiceStatus status={activeStatementDetail.status} />
              </div>
              <h3 className="text-xl font-black tracking-tighter text-text-base mt-2">
                Extrato de {activeStatementDetail.month}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="size-9 rounded-xl bg-page border border-border flex items-center justify-center text-text-muted hover:text-text-base hover:border-primary/50 transition-all cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Stepper de Progresso do Ciclo de Vida */}
          <div className="py-5 border-b border-border/60">
            <p className="text-[11px] font-black uppercase tracking-widest text-text-muted mb-3">
              Progresso da Fatura
            </p>
            <div className="grid grid-cols-4 gap-2 relative">
              {[
                {
                  label: 'Nota Fiscal',
                  icon: <FileUp size={15} />,
                  active:
                    !!activeStatementDetail.attachment &&
                    attachmentAvailability(activeStatementDetail.attachment) === 'PRESENT',
                },
                {
                  label: 'Submetido',
                  icon: <Clock size={15} />,
                  active:
                    activeStatementDetail.status === 'SUBMITTED' ||
                    activeStatementDetail.status === 'IN_REVIEW' ||
                    activeStatementDetail.status === 'APPROVED' ||
                    activeStatementDetail.status === 'PAID',
                },
                {
                  label: 'Aprovado',
                  icon: <FileCheck size={15} />,
                  active:
                    activeStatementDetail.status === 'APPROVED' ||
                    activeStatementDetail.status === 'PAID',
                },
                {
                  label: 'Pago',
                  icon: <CheckCircle2 size={15} />,
                  active: activeStatementDetail.status === 'PAID',
                },
              ].map((step, idx) => (
                <div key={idx} className="flex flex-col items-center text-center gap-1.5">
                  <div
                    className={`size-9 rounded-xl flex items-center justify-center transition-all ${
                      step.active
                        ? 'bg-primary text-white shadow-md shadow-primary/20 scale-105'
                        : 'bg-page border border-border text-text-muted'
                    }`}
                  >
                    {step.icon}
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-tight ${step.active ? 'text-text-base' : 'text-text-muted'}`}
                  >
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Informações da Fatura */}
          <div className="grid grid-cols-2 gap-3 py-5">
            <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Brindes Consumidos
              </p>
              <p className="text-lg font-black text-text-base mt-0.5">
                {activeStatementDetail.consumedGifts.toLocaleString('pt-BR')}
              </p>
              <QuantitativeNote count={activeStatementDetail.quantitativeCount} />
            </div>

            {/* Sem `canViewMonetaryTotals` o bloco some inteiro (PP-51), como na
                página antiga — não fica um "—" no lugar do valor. */}
            {canViewMonetaryTotals && (
              <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Valor a Repassar
                </p>
                <p className="text-lg font-black text-primary mt-0.5">
                  {formatCentsBRL(activeStatementDetail.invoiceAmountCents)}
                </p>
              </div>
            )}
          </div>

          {/* Alerta de Rejeição */}
          {activeStatementDetail.rejectionReason && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5 mb-5">
              <p className="text-xs font-black uppercase text-red-500 flex items-center gap-1.5">
                <Ban size={14} /> Devolvido para Correção
              </p>
              <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
                {activeStatementDetail.rejectionReason}
              </p>
            </div>
          )}

          {/* Bloco do Documento / Nota Fiscal (PP-67) */}
          <StatementInvoicePanel
            statement={{
              id: activeStatementDetail.id,
              status: activeStatementDetail.status,
              attachment: activeStatementDetail.attachment ?? null,
            }}
            establishmentName={establishmentName}
            period={activeStatementDetail.period}
            onChanged={onInvoiceChanged}
            onModalOpenChange={onInvoiceModalOpenChange}
          />
        </div>

        {/* Rodapé com Ações do Ciclo */}
        <div className="pt-5 border-t border-border/60 mt-5 flex flex-wrap gap-2.5">
          {activeStatementDetail.status === 'SUBMITTED' && (
            <Can requirement="canReviewStatements">
              <button
                type="button"
                disabled={isPending}
                onClick={onStartReview}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-primary-hover transition-all cursor-pointer shadow-md shadow-primary/20"
              >
                <Play size={15} /> Iniciar Análise da GAV
              </button>
            </Can>
          )}

          {activeStatementDetail.status === 'IN_REVIEW' && (
            <Can requirement="canReviewStatements">
              <div className="grid grid-cols-2 gap-2.5 w-full">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={onApprove}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
                >
                  <Check size={15} /> Aprovar Fatura
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={onReject}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-red-700 transition-all cursor-pointer shadow-md shadow-red-600/20"
                >
                  <Ban size={15} /> Rejeitar Fatura
                </button>
              </div>
            </Can>
          )}

          {activeStatementDetail.status === 'APPROVED' && (
            <Can requirement="canReviewStatements">
              <button
                type="button"
                onClick={onConfirmPayment}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-xs font-black uppercase text-white hover:bg-green-700 transition-all cursor-pointer shadow-md shadow-green-600/20"
              >
                <Check size={15} /> Confirmar Pagamento
              </button>
            </Can>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-black uppercase text-text-muted hover:text-text-base hover:bg-page transition-all cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
