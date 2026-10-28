import { AlertTriangle, X } from 'lucide-react'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { formatDate } from '../../../lib/format'
import type { ActiveVoucherItem } from '../types/voucher.types'
import { VOUCHER_STATUS_BADGE, isRenderableStatus } from '../voucher-status'

export interface ActiveVoucherWarningDialogProps {
  items: ActiveVoucherItem[]
  /**
   * Se quem emite pode trocar. `replaceVoucherId` é só da central (403
   * `REPLACE_RESTRICTED_TO_CENTRAL`, PP-346): um operador com escopo de
   * estabelecimento não vê "Trocar", só "Emitir um segundo".
   */
  canReplace: boolean
  /** Troca ESTE voucher ativo pelo novo (`replaceVoucherId`). */
  onReplace: (voucherId: string) => void
  /** Emite mais um, sem trocar nenhum (ainda exige justificativa). */
  onIssueSecond: () => void
  onBack: () => void
}

/**
 * O aviso de "este beneficiário já tem voucher ativo" (PP-144/PP-147), antes
 * do restante do formulário de emissão: trocar um deles (`replaceVoucherId`),
 * emitir mais um (com justificativa) ou voltar.
 */
export function ActiveVoucherWarningDialog({
  items,
  canReplace,
  onReplace,
  onIssueSecond,
  onBack,
}: ActiveVoucherWarningDialogProps) {
  useEscapeKey(onBack)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Beneficiário já tem voucher ativo"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in"
    >
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-5 animate-in zoom-in-95">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <AlertTriangle size={20} />
            </div>
            <h3 className="font-black text-lg text-text-base">Beneficiário já tem voucher ativo</h3>
          </div>
          <button
            type="button"
            onClick={onBack}
            aria-label="Fechar"
            className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <ul className="space-y-2">
          {items.map((item) => {
            const badge = VOUCHER_STATUS_BADGE[item.status] ?? {
              tone: 'slate' as const,
              label: item.status,
            }
            // A API lista o VALIDATED (reserva em andamento no balcão) entre os
            // ativos, mas recusa trocá-lo com 409 VOUCHER_IN_USE: o botão fica
            // desabilitado, com o motivo visível, em vez de levar o operador a
            // preencher tudo para receber a recusa. Mesmo predicado do Cancelar
            // no detalhe (`isRenderableStatus`: só ISSUED/AVAILABLE agem).
            const inUse = !isRenderableStatus(item.status)
            return (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-mono font-black text-sm text-text-base">{item.code}</p>
                  <p className="text-xs font-semibold text-text-muted truncate">
                    {item.benefit.name}
                    {item.establishment && <> [{item.establishment.name}]</>}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    Expira em {formatDate(item.expiresAt)}
                  </p>
                  {canReplace && inUse && (
                    <p
                      id={`in-use-${item.id}`}
                      className="text-[11px] font-semibold text-amber-600"
                    >
                      Reservado no balcão: não pode ser trocado agora.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge tone={badge.tone} label={badge.label} />
                  {canReplace && (
                    <button
                      type="button"
                      onClick={() => onReplace(item.id)}
                      disabled={inUse}
                      aria-describedby={inUse ? `in-use-${item.id}` : undefined}
                      title={
                        inUse
                          ? 'Este voucher está reservado no balcão e não pode ser trocado agora.'
                          : undefined
                      }
                      className="px-3 py-2 rounded-xl border border-border text-xs font-black text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    >
                      Trocar
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        <p className="text-xs font-medium text-text-muted">
          {canReplace
            ? items.some((item) => isRenderableStatus(item.status))
              ? 'Escolha "Trocar" para cancelar um dos ativos e emitir este no lugar, ou emita mais um — nos dois casos, com uma justificativa.'
              : 'Nenhum dos ativos pode ser trocado agora. Dá para emitir mais um, com uma justificativa.'
            : 'A troca é feita pela central. Dá para emitir mais um, com uma justificativa.'}
        </p>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={onIssueSecond}
            className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-black transition-colors cursor-pointer"
          >
            Emitir um segundo
          </button>
        </div>
      </div>
    </div>
  )
}
