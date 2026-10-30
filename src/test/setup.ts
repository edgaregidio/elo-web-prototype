import '@testing-library/jest-dom'
import { beforeEach } from 'vitest'
import { resetResendEmailVerificationStore } from '../features/auth/hooks/resend-email-verification-store'

beforeEach(() => {
  window.sessionStorage.clear()
  // A espera do "Enviar link de validação" é por conta e vive no módulo (os
  // botões da mesma conta a compartilham): um teste não herda a do anterior.
  resetResendEmailVerificationStore()
})

// Node's native, experimental Web Storage global (`--experimental-webstorage`)
// behaves inconsistently across Node versions: off by default on Node 22
// (confirmed: `globalThis.localStorage` is `undefined`), but observed
// installed-and-non-functional by default on newer Node (25.x) — an
// accessor property whose `getItem`/`setItem` are `undefined`, which
// shadows jsdom's own working `Storage` and breaks every test touching
// localStorage. Rather than pin this to a Node CLI flag (an
// `--experimental-*` flag is liable to be renamed or removed once the
// feature stabilizes, and this repo has no `.nvmrc` pinning local dev to a
// single Node version — CI is pinned to Node 22 today, but that's a
// separate, driftable fact), detect a missing/broken `localStorage` here
// and install a minimal in-memory polyfill only when needed. When the
// environment's own implementation already works (e.g. Node 22, where the
// native global is simply absent), this is a no-op and jsdom's own
// `Storage` is used untouched.
function installLocalStorageStubIfBroken() {
  const existing = globalThis.localStorage as Storage | undefined
  if (
    existing &&
    typeof existing.getItem === 'function' &&
    typeof existing.setItem === 'function'
  ) {
    return
  }

  const store = new Map<string, string>()
  const stub: Storage = {
    getItem: (key) => (store.has(key) ? (store.get(key) ?? null) : null),
    setItem: (key, value) => {
      store.set(key, String(value))
    },
    removeItem: (key) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    key: (index) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size
    },
  }

  Object.defineProperty(globalThis, 'localStorage', {
    value: stub,
    configurable: true,
    writable: true,
  })
}

installLocalStorageStubIfBroken()

/**
 * jsdom implements no `ResizeObserver`, and `@headlessui/react` constructs one
 * while closing a Combobox (`utils/element-movement.js`). The throw lands
 * OUTSIDE the React render as an unhandled exception, so the failure reads as
 * "Vitest caught 1 unhandled error" pointing at whichever test happened to be
 * running — never at the missing global.
 *
 * A no-op stub is the right shape here rather than a real polyfill: jsdom
 * computes no layout at all, so nothing would ever resize and every callback a
 * faithful implementation could fire would be firing on made-up numbers. The
 * behaviour that genuinely depends on measurement — the dropdown anchoring
 * itself under the field, flipping when it runs out of room — is verified in a
 * browser instead.
 */
function installResizeObserverStub(): void {
  if (typeof globalThis.ResizeObserver === 'function') return

  class ResizeObserverStub implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  Object.defineProperty(globalThis, 'ResizeObserver', {
    value: ResizeObserverStub,
    configurable: true,
    writable: true,
  })
}

installResizeObserverStub()

/**
 * jsdom implements no `window.matchMedia` at all (PP-470:
 * `src/hooks/use-media-query.ts`, used by `DataTable` for the responsive
 * table/cards fallback, calls it unconditionally on every render). The
 * hook itself stays unguarded — in a real browser `matchMedia` always
 * exists — so any test that mounts a `DataTable`-backed component without
 * itself mocking `useMediaQuery` crashes with `window.matchMedia is not a
 * function` before this stub.
 *
 * A no-op/never-matches stub is the right shape here, same reasoning as
 * `ResizeObserverStub` above: jsdom computes no real layout or viewport,
 * so there is no genuine "does this media query match" answer to give —
 * `matches: false` just means "assume the widest/default case" (e.g.
 * `DataTable`'s `effectiveViewMode` falls back to `'table'`, not
 * `'cards'`), which is what every test not specifically exercising the
 * responsive behavior already expects. Tests that DO need to exercise it
 * (`DataTable.test.tsx`) mock `useMediaQuery` directly instead of relying
 * on this stub's `matches` value.
 */
function installMatchMediaStub(): void {
  if (typeof globalThis.matchMedia === 'function') return

  const stub = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList

  Object.defineProperty(globalThis, 'matchMedia', {
    value: stub,
    configurable: true,
    writable: true,
  })
}

installMatchMediaStub()
