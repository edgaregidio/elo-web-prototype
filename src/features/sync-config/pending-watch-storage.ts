import type { PendingWatch } from './sync-config-state'
import { createUserSessionStore } from './user-session-store'

/**
 * Desde quando esta aba vê o push pendente atual. Guardado — e não só na
 * memória — porque sem nenhum registro de push o tempo observado é o ÚNICO
 * critério de travado: recarregar a página não pode zerá-lo.
 */
const pendingWatchStore = createUserSessionStore<PendingWatch>('pending-watch', (raw) => {
  const stored = raw as Partial<PendingWatch> | null
  return typeof stored?.key === 'string' && typeof stored.since === 'number'
    ? { key: stored.key, since: stored.since }
    : null
})

export const loadPendingWatch = pendingWatchStore.load
export const storePendingWatch = pendingWatchStore.store
