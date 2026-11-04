export const LIST_STATE_PREFIX = 'list-state:'

export function readStoredListState(storageKey: string): string | null {
  try {
    return window.sessionStorage.getItem(storageKey)
  } catch {
    return null
  }
}

export function writeStoredListState(storageKey: string, value: string): void {
  try {
    window.sessionStorage.setItem(storageKey, value)
  } catch {
    // URL state remains available when storage is blocked or full.
  }
}

export function removeStoredListState(storageKey: string): void {
  try {
    window.sessionStorage.removeItem(storageKey)
  } catch {
    // URL state remains available when storage is blocked.
  }
}

const LIST_STATE_OWNER_KEY = 'list-state-owner'

/**
 * Tie this tab's stored filters to the account entering it, forgetting them
 * when they belong to someone else. A session teardown clears them too, but a
 * tab that was restored or duplicated after the session ended elsewhere never
 * runs one, and would hand the previous account's search to the next.
 */
export function claimStoredListStates(ownerId: string): void {
  try {
    const storage = window.sessionStorage
    if (storage.getItem(LIST_STATE_OWNER_KEY) === ownerId) return
    clearStoredListStates()
    storage.setItem(LIST_STATE_OWNER_KEY, ownerId)
  } catch {
    // Unavailable storage must not prevent sign-in.
  }
}

const sessionEndCleanups = new Set<() => void>()

/**
 * Register a cleanup that runs whenever the authenticated session ends (the
 * same moments as `clearStoredListStates`): for session-scoped state that does
 * not live under `LIST_STATE_PREFIX`, like the batch queue's in-memory copy.
 */
export function onSessionEndCleanup(cleanup: () => void): void {
  sessionEndCleanups.add(cleanup)
}

/** Forget every route's filters when the authenticated session ends. */
export function clearStoredListStates(): void {
  sessionEndCleanups.forEach((cleanup) => cleanup())
  try {
    const storage = window.sessionStorage
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index)
      if (key?.startsWith(LIST_STATE_PREFIX)) storage.removeItem(key)
    }
  } catch {
    // Unavailable storage must not prevent logout.
  }
}
