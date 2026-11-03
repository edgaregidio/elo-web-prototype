import {
  Banknote,
  Bell,
  FileCheck,
  FileMinus,
  FileText,
  FileX,
  KeyRound,
  Scale,
  Send,
  TicketX,
  type LucideIcon,
} from 'lucide-react'
import type { NotificationType } from '../types/notification.types'

const ICON_BY_TYPE: Record<NotificationType, LucideIcon> = {
  STATEMENT_PENDING_ATTACHMENT: FileText,
  STATEMENT_SUBMITTED: Send,
  STATEMENT_APPROVED: FileCheck,
  STATEMENT_REJECTED: FileX,
  STATEMENT_PAID: Banknote,
  EXCEPTION_ADJUDICATED: Scale,
  VOUCHER_CANCELLED: TicketX,
  STATEMENT_ATTACHMENT_REMOVED: FileMinus,
  PAYABLE_PAID: Banknote,
  PASSWORD_RESET_BY_ADMIN: KeyRound,
}

const TONE_BY_TYPE: Partial<Record<NotificationType, string>> = {
  STATEMENT_REJECTED: 'bg-red-500/10 text-red-600',
  STATEMENT_ATTACHMENT_REMOVED: 'bg-red-500/10 text-red-600',
  VOUCHER_CANCELLED: 'bg-red-500/10 text-red-600',
  STATEMENT_APPROVED: 'bg-emerald-500/10 text-emerald-600',
  STATEMENT_PAID: 'bg-emerald-500/10 text-emerald-600',
  PAYABLE_PAID: 'bg-emerald-500/10 text-emerald-600',
  STATEMENT_PENDING_ATTACHMENT: 'bg-amber-500/10 text-amber-600',
}

/** Ícone por tipo (lucide), decorativo: o texto do item já diz o que é. */
export function NotificationTypeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const Icon = ICON_BY_TYPE[type as NotificationType] ?? Bell
  const tone = TONE_BY_TYPE[type as NotificationType] ?? 'bg-primary/10 text-primary'
  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${tone}`}
    >
      <Icon size={size} />
    </span>
  )
}
