import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck,
  FileText,
  FileUp,
  Play,
  X,
} from 'lucide-react'
import { Can } from '../../auth/components/Can'
import { notify } from '../../../components/@core/CustomToast'
import { getStatementDetail } from '../../statements/api/statements-api'
import { InvoiceStatus } from './InvoiceStatus'
import type { MonthlyStatement } from './monthly-statement'

/** Popover / Modal de Gestão da Fatura e Ciclo de Vida. */
export function StatementPopover({
  statement: activeStatementDetail,
  isPending,
  onClose,
  onStartReview,
  onApprove,
  onReject,
  onConfirmPayment,
}: {
  statement: MonthlyStatement
  isPending: boolean
  onClose: () => void
  onStartReview: () => void | Promise<void>
  onApprove: () => void
  onReject: () => void
  onConfirmPayment: () => void
}) {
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
                  active: Boolean(activeStatementDetail.attachment?.present),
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
            </div>

            <div className="rounded-2xl bg-page/50 border border-border/50 p-3.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Valor a Repassar
              </p>
              <p className="text-lg font-black text-primary mt-0.5">
                {activeStatementDetail.invoiceAmount.toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })}
              </p>
            </div>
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

          {/* Bloco do Documento / Nota Fiscal */}
          <div className="rounded-2xl border border-border/70 bg-page/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="size-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <FileText size={18} />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase text-text-base">
                    Documento Fiscal (NF)
                  </h4>
                  <p className="text-[11px] font-medium text-text-muted">
                    {activeStatementDetail.attachment?.present
                      ? 'Nota fiscal anexada com sucesso'
                      : 'Pendente de envio'}
                  </p>
                </div>
              </div>

              {
                activeStatementDetail.attachment?.present ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (activeStatementDetail.attachment?.url) {
                        window.open(activeStatementDetail.attachment.url, '_blank')
                        return
                      }
                      try {
                        const detail = await getStatementDetail(activeStatementDetail.id)
                        if (detail.attachment?.url) {
                          window.open(detail.attachment.url, '_blank')
                        } else {
                          notify.error(
                            'Documento indisponível',
                            'A URL pré-assinada não foi retornada.',
                          )
                        }
                      } catch {
                        notify.error('Erro ao obter documento da fatura')
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-black uppercase text-white hover:bg-primary-hover transition-all shadow-sm cursor-pointer"
                  >
                    <Eye size={14} /> Abrir NF
                  </button>
                ) : null
                /*
                <button
                  type="button"
                  onClick={() => {
                    setStatementToAttach(activeStatementDetail)
                    setActiveStatementDetail(null)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-white px-3.5 py-2 text-xs font-black uppercase hover:bg-amber-600 transition-all cursor-pointer"
                >
                  <FileUp size={14} /> Anexar NF
                </button>
                */
              }
            </div>
          </div>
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
