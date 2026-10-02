import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { formatDateTime } from '../../../lib/format'
import { NOTIFICATION_STATUS_LABELS } from '../timeline-labels'
import type { NotificationStatus, VoucherNotification } from '../types/voucher.types'

const TONES: Record<NotificationStatus, BadgeTone> = {
  SENT: 'green',
  FAILED: 'red',
  SKIPPED_NO_CONTACT: 'amber',
  SKIPPED_DISABLED: 'slate',
}

export function VoucherNotificationsTable({ items }: { items: VoucherNotification[] }) {
  if (items.length === 0) {
    return <p className="text-sm font-medium text-text-muted">Nenhum envio registrado.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-[10px] font-black uppercase tracking-widest text-text-muted">
          <tr>
            <th className="py-2 pr-3">Canal</th>
            <th className="py-2 pr-3">Modelo</th>
            <th className="py-2 pr-3">Destinatário</th>
            <th className="py-2 pr-3">Status</th>
            <th className="py-2 pr-3">Data</th>
            <th className="py-2">Erro</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {items.map((n) => (
            <tr key={n.id}>
              <td className="py-2 pr-3 font-bold text-text-base">{n.channel}</td>
              <td className="py-2 pr-3 text-text-muted">{n.template}</td>
              <td className="py-2 pr-3 text-text-base">{n.recipient}</td>
              <td className="py-2 pr-3">
                <StatusBadge tone={TONES[n.status]} label={NOTIFICATION_STATUS_LABELS[n.status]} />
              </td>
              <td className="py-2 pr-3 text-text-muted">{formatDateTime(n.attemptedAt)}</td>
              <td className="py-2 text-xs text-red-600">{n.detail ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
