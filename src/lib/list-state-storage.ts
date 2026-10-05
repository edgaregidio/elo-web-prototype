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

/** Forget every route's filters when the authenticated session ends. */
export function clearStoredListStates(): void {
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
