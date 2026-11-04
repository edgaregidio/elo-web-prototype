import type { PageResult } from '../../../types/pagination.types'

/** Os 10 tipos do catálogo da caixa de notificações (spec PP-24, §2.2). */
export const NOTIFICATION_TYPES = [
  'STATEMENT_PENDING_ATTACHMENT',
  'STATEMENT_SUBMITTED',
  'STATEMENT_APPROVED',
  'STATEMENT_REJECTED',
  'STATEMENT_PAID',
  'EXCEPTION_ADJUDICATED',
  'VOUCHER_CANCELLED',
  'STATEMENT_ATTACHMENT_REMOVED',
  'PAYABLE_PAID',
  'PASSWORD_RESET_BY_ADMIN',
] as const

export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export const NOTIFICATION_TYPE_LABEL: Record<NotificationType, string> = {
  STATEMENT_PENDING_ATTACHMENT: 'Extrato fechado',
  STATEMENT_SUBMITTED: 'NF recebida',
  STATEMENT_APPROVED: 'Extrato aprovado',
  STATEMENT_REJECTED: 'NF recusada',
  STATEMENT_PAID: 'Extrato pago',
  EXCEPTION_ADJUDICATED: 'Exceção decidida',
  VOUCHER_CANCELLED: 'Voucher cancelado',
  STATEMENT_ATTACHMENT_REMOVED: 'NF removida',
  PAYABLE_PAID: 'Pagamento confirmado',
  PASSWORD_RESET_BY_ADMIN: 'Senha redefinida',
}

/**
 * Os tipos que chegam a um estabelecimento (PP-626), na ordem do catálogo:
 * extrato fechado, aprovado, NF recusada, pago, exceção julgada e NF removida.
 * "NF recebida" é da central (`STATEMENT_SUBMITTED`) e `PAYABLE_PAID` ainda não
 * tem produtor; os demais são da GAV.
 */
export const PARTNER_NOTIFICATION_TYPES: readonly NotificationType[] = [
  'STATEMENT_PENDING_ATTACHMENT',
  'STATEMENT_APPROVED',
  'STATEMENT_REJECTED',
  'STATEMENT_PAID',
  'EXCEPTION_ADJUDICATED',
  'STATEMENT_ATTACHMENT_REMOVED',
]

/** Os tipos do seletor e das preferências para o modo em uso. */
export function notificationTypesFor(partner: boolean): readonly NotificationType[] {
  return partner ? PARTNER_NOTIFICATION_TYPES : NOTIFICATION_TYPES
}

/** O rótulo pt-BR de um tipo; um tipo que este web não conhece aparece cru. */
export function notificationTypeLabel(type: string): string {
  return NOTIFICATION_TYPE_LABEL[type as NotificationType] ?? type
}

export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'PUSH'

export type NotificationRelatedEntityType = 'STATEMENT' | 'EXCEPTION' | 'VOUCHER' | 'USER'

/**
 * Um item da caixa (`GET /notifications`). `type` é `string` de propósito:
 * um tipo que a API passe a emitir antes desta versão do web conhecê-lo
 * ainda é listado (e `linkFor` devolve `null` para ele — só marca lida).
 */
export interface NotificationItem {
  id: string
  type: NotificationType | (string & {})
  title: string
  body: string
  data: Record<string, unknown>
  relatedEntityType: NotificationRelatedEntityType | (string & {})
  relatedEntityId: string | null
  readAt: string | null
  createdAt: string
  /**
   * Destinos por cliente (PP-627). `web` é um caminho do Partner Web, só nos
   * tipos do parceiro; `app` é sempre `null` por ora. Opcional: uma API
   * anterior ao PP-627 não manda o campo.
   */
  links?: NotificationLinks
}

export interface NotificationLinks {
  web: string | null
  app: string | null
}

export interface ListNotificationsParams {
  unread?: boolean
  type?: string
  limit?: number
  offset?: number
}

/** `unreadCount` é sempre do chamador inteiro, ignorando os filtros. */
export interface NotificationListResult extends PageResult<NotificationItem> {
  unreadCount: number
}

export interface NotificationPreference {
  type: NotificationType | (string & {})
  channel: NotificationChannel
  enabled: boolean
  /** `inAppLocked && channel === 'IN_APP'`: o canal não pode ser desligado. */
  locked: boolean
}

export interface NotificationPreferenceInput {
  type: string
  channel: NotificationChannel
  enabled: boolean
}

export interface NotificationPreferencesResult {
  items: NotificationPreference[]
}
