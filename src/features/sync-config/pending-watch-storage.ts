import type { PendingWatch } from './sync-config-state'

/** Por usuário, como a edição local: outro superadmin na mesma aba não herda. */
function storageKey(userId: string): string {
  return `pagana:sync-config:pending-watch:${userId}`
}

/**
 * Desde quando esta aba vê o push pendente atual. Em `sessionStorage` — e
 * não só na memória — porque sem nenhum registro de push o tempo observado é
 * o ÚNICO critério de travado: recarregar a página não pode zerá-lo. Falha
 * de armazenamento só desliga a conveniência.
 */
export function loadPendingWatch(userId: string): PendingWatch | null {
  try {
    const raw = sessionStorage.getItem(storageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingWatch>
    return typeof parsed?.key === 'string' && typeof parsed.since === 'number'
      ? { key: parsed.key, since: parsed.since }
      : null
  } catch {
    return null
  }
}

export function storePendingWatch(userId: string, watch: PendingWatch | null): void {
  try {
    if (watch) sessionStorage.setItem(storageKey(userId), JSON.stringify(watch))
    else sessionStorage.removeItem(storageKey(userId))
  } catch {
    // Sem armazenamento, a contagem só não sobrevive a recarregar.
  }
}
