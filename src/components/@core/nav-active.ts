import { matchPath } from 'react-router-dom'
import type { NavEntry } from './nav-items'

function isActivePath(to: string, pathname: string): boolean {
  return matchPath({ path: to, end: to === '/' }, pathname) !== null
}

/**
 * The single, most specific active leaf for the current path. Several leaves
 * can prefix-match the same pathname (e.g. a leaf `/parceiros` and a deeper
 * route under it both matching `/parceiros/abc`); only the longest `to`
 * wins, so exactly one leaf (if any) is ever active.
 *
 * Split out of SidebarLeft.tsx (PP-101 review): a component file can only
 * export components under the `react-refresh/only-export-components` lint
 * rule, and this pure function needed a direct unit test — today's
 * `NAV_ITEMS` has no two leaves in a prefix relationship any more (that
 * scenario disappeared with the "Benefícios" leaf), so the "longest wins"
 * branch has no live fixture through SidebarLeft itself; see
 * nav-active.test.ts for a synthetic fixture that does.
 */
export function mostSpecificActiveTo(
  items: readonly NavEntry[],
  pathname: string,
): string | undefined {
  let best: string | undefined
  for (const entry of items) {
    const leaves = entry.kind === 'leaf' ? [entry] : entry.children
    for (const leaf of leaves) {
      if (isActivePath(leaf.to, pathname) && (!best || leaf.to.length > best.length)) {
        best = leaf.to
      }
    }
  }
  return best
}
