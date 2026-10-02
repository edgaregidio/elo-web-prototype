import type {
  NotificationStatus,
  TimelineItem,
  TimelineKind,
  TseState,
} from './types/voucher.types'

export const TIMELINE_KIND_LABELS: Record<TimelineKind, string> = {
  ISSUED: 'Emitido',
  READ: 'Lido',
  RESERVED: 'Reservado',
  CONSUMED: 'Consumido',
  CONSUMPTION_REATTRIBUTED: 'Consumo reatribuído',
  REVERTED: 'Revertido',
  EXPIRED: 'Expirado',
  CANCELLED: 'Cancelado',
  REJECTED: 'Recusado',
}

const REASON_LABELS: Record<string, string> = {
  TSE_REVERSED: 'estornado no TSE',
}

const OUTCOME_LABELS: Record<string, string> = {
  EXPIRED: 'expirado',
  NOT_FOUND: 'não encontrado',
  ALREADY_CONSUMED: 'já consumido',
  CANCELLED: 'cancelado',
  BLOCKED: 'bloqueado',
}

/** O rótulo do evento, com o motivo/resultado quando o cadastro o conhece. */
export function describeTimelineItem(item: TimelineItem): string {
  const label = TIMELINE_KIND_LABELS[item.kind]
  const detail =
    (item.reason && (REASON_LABELS[item.reason] ?? item.reason)) ||
    (item.outcome && (OUTCOME_LABELS[item.outcome] ?? item.outcome)) ||
    null
  return detail ? `${label} — ${detail}` : label
}

export const TSE_STATE_LABELS: Record<TseState, string> = {
  MIRRORED: 'Espelhado do TSE',
  WRITTEN: 'Gravado no TSE',
  PENDING: 'Pendente',
  SKIPPED: 'Não enviado',
  FAILED: 'Falhou',
  NOT_APPLICABLE: 'Não se aplica',
}

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  SENT: 'Enviado',
  FAILED: 'Falhou',
  SKIPPED_NO_CONTACT: 'Sem contato',
  SKIPPED_DISABLED: 'Envio desligado',
}
