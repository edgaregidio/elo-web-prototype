/**
 * Where to go after login: the page the user asked for before being sent to
 * `/login` (`state.from`, set by `ProtectedRoute`), or `/`.
 *
 * Only an in-app path is accepted: it must start with exactly one `/`.
 * `//host`, `/\host` (browsers read both as another origin), absolute URLs,
 * pathnames carrying a raw tab/newline/carriage return, non-strings and
 * `/login` itself all fall back to `/`.
 */
export function loginRedirectTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null | undefined)?.from
  if (typeof from !== 'object' || from === null) return '/'

  const { pathname, search, hash } = from as Record<string, unknown>
  if (typeof pathname !== 'string' || !isInAppPath(pathname) || pathname === '/login') return '/'

  return `${pathname}${typeof search === 'string' ? search : ''}${typeof hash === 'string' ? hash : ''}`
}

function isInAppPath(pathname: string): boolean {
  return (
    pathname.startsWith('/') &&
    !pathname.startsWith('//') &&
    !pathname.startsWith('/\\') &&
    !/[\t\n\r]/.test(pathname)
  )
}
