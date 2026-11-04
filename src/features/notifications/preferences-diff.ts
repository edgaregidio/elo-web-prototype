import type {
  NotificationChannel,
  NotificationPreference,
  NotificationPreferenceInput,
} from './types/notification.types'

export function preferenceKey(type: string, channel: NotificationChannel): string {
  return `${type}:${channel}`
}

/**
 * Só o que mudou em relação à matriz lida — o `PUT` é um upsert e "ausente
 * não muda": mandar a matriz inteira regravaria o que a pessoa não tocou.
 * Um canal ligado e desligado de novo não conta. Uma célula `locked` (hoje,
 * o IN_APP de um tipo de ação; em qualquer canal, como a tela a trata) nunca
 * é mandada: a API recusa o pedido inteiro, e
 * um rascunho que sobrou de antes de a matriz marcá-la travada deixaria
 * "Salvar" falhando para sempre.
 */
export function changedPreferences(
  saved: NotificationPreference[],
  draft: Record<string, boolean>,
): NotificationPreferenceInput[] {
  const changes: NotificationPreferenceInput[] = []
  for (const preference of saved) {
    if (preference.locked) continue
    const next = draft[preferenceKey(preference.type, preference.channel)]
    if (next !== undefined && next !== preference.enabled) {
      changes.push({ type: preference.type, channel: preference.channel, enabled: next })
    }
  }
  return changes
}
