import { rejectionReasonOf } from '../../partners/rejection-reason'
import { formatDateTime } from '../../../lib/format'
import type { StatementDetail } from '../../statements/types/statement.types'

export const NO_REJECTION_REASON = 'A GAV não informou o motivo.'

/**
 * O motivo da recusa escrito pela GAV (PP-574), só num extrato `REJECTED`.
 * `reason` ausente não esconde o bloco — o parceiro precisa saber que foi
 * recusado e que não há motivo registrado. O texto vai inteiro (a API aceita
 * até 1000 caracteres), preservando as quebras de linha.
 */
export function RejectionReasonCard({
  detail,
}: {
  detail: Pick<StatementDetail, 'status' | 'reason' | 'rejectionReason' | 'statusChangedAt'>
}) {
  if (detail.status !== 'REJECTED') return null
  const reason = rejectionReasonOf(detail)?.trim()

  return (
    <section
      aria-labelledby="rejection-reason-title"
      className="rounded-2xl border border-red-500/40 bg-red-500/5 p-5"
    >
      <h2
        id="rejection-reason-title"
        className="text-[11px] font-semibold uppercase tracking-wider text-red-500"
      >
        Motivo da recusa
      </h2>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm font-bold text-text-base">
        {reason ? reason : NO_REJECTION_REASON}
      </p>
      <p className="mt-2 text-xs font-bold text-text-muted">
        Recusado em {formatDateTime(detail.statusChangedAt)}
      </p>
    </section>
  )
}
