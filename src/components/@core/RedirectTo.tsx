import { Navigate, useLocation, useParams } from 'react-router-dom'

/**
 * Redirect from a legacy path to its new one. `to` may carry `:params`, filled
 * from the current route's params; the query string and hash are kept, so old
 * bookmarks such as `/partners?q=x` land on `/parceiros?q=x`.
 */
export function RedirectTo({ to }: { to: string }) {
  const params = useParams()
  const { search, hash } = useLocation()
  const pathname = to.replace(/:(\w+)/g, (_, name: string) =>
    encodeURIComponent(params[name] ?? ''),
  )
  return <Navigate to={{ pathname, search, hash }} replace />
}
