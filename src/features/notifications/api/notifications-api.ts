import { apiRequest } from '../../../lib/api/api-client'
import type {
  ListNotificationsParams,
  NotificationItem,
  NotificationListResult,
  NotificationPreferenceInput,
  NotificationPreferencesResult,
} from '../types/notification.types'

const BASE = '/notifications'

/**
 * `GET /notifications` (PP-89, spec §2.5): página em `createdAt desc`,
 * `unreadCount` do chamador inteiro. `skipHealthNotification` é para o poll
 * do contador: uma API fora do ar não levanta o banner a cada minuto.
 */
export async function listNotifications(
  params: ListNotificationsParams = {},
  options: { skipHealthNotification?: boolean; skipRefresh?: boolean; signal?: AbortSignal } = {},
): Promise<NotificationListResult> {
  const search = new URLSearchParams()
  if (params.unread !== undefined) search.set('unread', String(params.unread))
  if (params.type) search.set('type', params.type)
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.offset !== undefined) search.set('offset', String(params.offset))
  const query = search.toString()

  const response = await apiRequest<NotificationListResult>(`${BASE}${query ? `?${query}` : ''}`, {
    op: 'notification.list',
    ...(options.skipHealthNotification ? { skipHealthNotification: true } : {}),
    ...(options.skipRefresh ? { skipRefresh: true } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  })
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0, unreadCount: 0 }
}

/** `PATCH /notifications/{id}/read`: idempotente; 404 se não for do chamador. */
export function markRead(id: string): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(`${BASE}/${encodeURIComponent(id)}/read`, {
    op: 'notification.markRead',
    method: 'PATCH',
  })
}

/**
 * `POST /notifications/read-all`: marca só `readAt IS NULL AND createdAt <= before`.
 * O sino manda `before` = o `createdAt` mais novo da lista que ele mostra (um
 * instante do servidor), para um item que chegou depois continuar não lido.
 */
export function markAllRead(before: string): Promise<{ updated: number }> {
  // `before` obrigatório: sem ele o servidor marcaria a caixa inteira, inclusive
  // o que a pessoa nunca viu.
  return apiRequest<{ updated: number }>(`${BASE}/read-all`, {
    op: 'notification.markAllRead',
    method: 'POST',
    body: { before },
  })
}

/** `GET /notifications/preferences`: a matriz tipo × canal com o efetivo. */
export function getPreferences(): Promise<NotificationPreferencesResult> {
  return apiRequest<NotificationPreferencesResult>(`${BASE}/preferences`, {
    op: 'notification.preferences',
  })
}

/** `PUT /notifications/preferences`: upsert só dos itens enviados. */
export function putPreferences(
  items: NotificationPreferenceInput[],
): Promise<NotificationPreferencesResult> {
  return apiRequest<NotificationPreferencesResult>(`${BASE}/preferences`, {
    op: 'notification.updatePreferences',
    method: 'PUT',
    body: { items },
  })
}
