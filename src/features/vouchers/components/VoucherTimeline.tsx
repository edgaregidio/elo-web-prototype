import {
  AlertCircle,
  Ban,
  CalendarX,
  CheckCircle2,
  Clock,
  CircleDot,
  Eye,
  RefreshCw,
  Ticket,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { formatDateTime } from '../../../lib/format'
import { METHOD_LABELS, describeActor, describeTimelineItem } from '../timeline-labels'
import type { TimelineKind, VoucherTimeline as VoucherTimelineData } from '../types/voucher.types'

const ICONS: Record<TimelineKind, LucideIcon> = {
  ISSUED: Ticket,
  READ: Eye,
  RESERVED: Clock,
  CONSUMED: CheckCircle2,
  CONSUMPTION_REATTRIBUTED: RefreshCw,
  REVERTED: Undo2,
  EXPIRED: CalendarX,
  CANCELLED: Ban,
  REJECTED: AlertCircle,
}

export function VoucherTimeline({ timeline }: { timeline: VoucherTimelineData }) {
  return (
    <div>
      {timeline.items.length === 0 && (
        <p className="text-sm font-medium text-text-muted">Nenhum evento registrado.</p>
      )}
      <ol className="space-y-3">
        {timeline.items.map((item, i) => {
          const Icon = ICONS[item.kind] ?? CircleDot
          const who = item.actor ? describeActor(item.actor) : null
          return (
            <li
              key={`${item.occurredAt}-${i}`}
              className="flex gap-3 rounded-2xl border border-border/50 bg-page/50 p-3"
            >
              <div className="w-9 h-9 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Icon size={16} />
              </div>
              <div className="min-w-0 text-sm">
                <p className="font-bold text-text-base">{describeTimelineItem(item)}</p>
                <p className="text-xs text-text-muted font-medium">
                  {formatDateTime(item.occurredAt)}
                  {who && (
                    <>
                      {' · '}
                      <span title={who.title}>{who.text}</span>
                    </>
                  )}
                  {item.method ? ` · ${METHOD_LABELS[item.method] ?? item.method}` : ''}
                  {item.offline ? ' · offline' : ''}
                </p>
                {item.details && (
                  <details className="mt-1 text-xs text-text-muted">
                    <summary className="cursor-pointer">Detalhes</summary>
                    <pre className="whitespace-pre-wrap break-all">
                      {JSON.stringify(item.details)}
                    </pre>
                  </details>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {timeline.truncated && (
        <p className="mt-3 text-xs font-bold text-amber-600">
          Mostrando os 500 eventos mais recentes; há registros anteriores a estes.
        </p>
      )}
    </div>
  )
}
