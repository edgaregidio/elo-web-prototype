import { vi } from 'vitest'

type Listener = (event: MediaQueryListEvent) => void

/**
 * Só para os testes: um `window.matchMedia` controlável para
 * `(prefers-color-scheme: dark)`. `set(true)` muda o sistema e avisa os
 * ouvintes de `change`.
 */
export function mockSystemColorScheme(initialDark: boolean) {
  let dark = initialDark
  const listeners = new Set<Listener>()
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query.includes('dark') ? dark : false
    },
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  }))
  vi.stubGlobal('matchMedia', matchMedia)
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMedia,
  })
  return {
    listenerCount: () => listeners.size,
    set(next: boolean) {
      dark = next
      listeners.forEach((listener) => listener({ matches: next } as MediaQueryListEvent))
    },
  }
}
