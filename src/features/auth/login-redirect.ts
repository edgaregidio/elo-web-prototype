import type { Location } from 'react-router-dom'

/**
 * Where to go after login: the page the user asked for before being sent to
 * `/login` (`state.from`, set by `ProtectedRoute`), or `/`. A `from` pointing
 * back to `/login` is ignored.
 */
export function loginRedirectTarget(state: unknown): string {
  const from = (state as { from?: Partial<Location> } | null)?.from
  if (!from?.pathname || from.pathname === '/login') return '/'
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`
}
