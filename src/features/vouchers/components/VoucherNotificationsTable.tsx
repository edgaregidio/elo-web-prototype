import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { TruncatedText } from '../../../components/list/TruncatedText'
import { formatDateTime } from '../../../lib/format'
import { NOTIFICATION_STATUS_LABELS } from '../timeline-labels'
import type { NotificationStatus, VoucherNotification } from '../types/voucher.types'

const TONES: Record<NotificationStatus, BadgeTone> = {
  SENT: 'green',
  FAILED: 'red',
  SKIPPED_NO_CONTACT: 'amber',
  SKIPPED_DISABLED: 'slate',
}

/** Status que esta Web ainda não conhece: rótulo cru e tom neutro, nunca vazio. */
const toneOf = (status: NotificationStatus): BadgeTone => TONES[status] ?? 'slate'
const labelOf = (status: NotificationStatus): string => NOTIFICATION_STATUS_LABELS[status] ?? status

export function VoucherNotificationsTable({ items }: { items: VoucherNotification[] }) {
  if (items.length === 0) {
    return <p className="text-sm font-medium text-text-muted">Nenhum envio registrado.</p>
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm border-collapse">
        <thead className="border-b border-border/60 bg-surface text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          <tr>
            <th className="p-3">Canal</th>
            <th className="p-3">Modelo</th>
            <th className="p-3">Destinatário</th>
            <th className="p-3">Status</th>
            <th className="p-3">Data</th>
            <th className="p-3">Detalhe</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/40 bg-surface">
          {items.map((n) => (
            <tr key={n.id}>
              <td className="p-3 font-medium text-text-base">{n.channel}</td>
              <td className="p-3 text-text-muted">{n.template}</td>
              {/* Envio automático sem destinatário registrado vem com "". */}
              <td className="p-3 text-text-base">
                <TruncatedText
                  value={n.recipient || 'Não registrado'}
                  maxWidthClass="max-w-[200px]"
                />
              </td>
              <td className="p-3">
                <StatusBadge tone={toneOf(n.status)} label={labelOf(n.status)} />
              </td>
              <td className="p-3 text-text-muted whitespace-nowrap">
                {formatDateTime(n.attemptedAt)}
              </td>
              {/* `detail` é o detalhe do provedor, também em envio bem-sucedido:
                  tom de erro só quando o envio falhou. */}
              <td className="p-3 text-xs">
                <TruncatedText
                  value={n.detail ?? ''}
                  maxWidthClass="max-w-[240px]"
                  className={n.status === 'FAILED' ? 'text-red-600' : 'text-text-muted'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
