// Interactive descendants a row-link/row-click must ignore: their own
// handler runs instead of the row's (e.g. the "desativar" button inside a
// Partners row, or the row's own `<Link>` cell) and the row itself never
// navigates. Widened in the PP-101 review to also cover a `<label>` wrapping
// a checkbox/radio, other common ARIA widgets, and an explicit opt-out
// (`data-row-ignore`) for anything else a column wants to shield from the
// row click. Extracted from `DataTable.tsx` (PP-469) so `ListCard` — a
// card `<div>`, not a `<tr>` — reuses the exact same guard instead of a
// second implementation that could drift.
const INTERACTIVE_SELECTOR =
  'button,a,input,select,textarea,label,summary,[contenteditable],[role=menuitem],' +
  '[role=checkbox],[role=switch],[role=button],[role=menu],[role=dialog],[role=option],' +
  '[role=tab],[data-row-ignore]'

/**
 * True when the event landed on an interactive descendant of `row`. The
 * `closest` lookup is bounded to the row (PP-101, revisão #88): an ancestor
 * of the whole table that happens to match the selector (a `role="dialog"`
 * drawer, a `<label>`, a `data-row-ignore` wrapper...) must not swallow
 * every row click — and the row itself never counts as its own descendant.
 */
export function isInteractiveTarget(row: Element, event: { target: EventTarget | null }): boolean {
  let hit = (event.target as Element | null)?.closest(INTERACTIVE_SELECTOR)
  // `data-row-passthrough`: focável por acessibilidade (o gatilho de tooltip
  // do `StatusBadge`, PP-95), mas sem ação própria — não conta como
  // interativo, e a busca continua acima dele: dentro de uma célula blindada
  // (`data-row-ignore`) ou de outro controle, a blindagem vale (review da PR
  // #140).
  while (hit?.hasAttribute('data-row-passthrough')) {
    hit = hit.parentElement?.closest(INTERACTIVE_SELECTOR)
  }
  return hit != null && hit !== row && row.contains(hit)
}

/**
 * True when there is a non-collapsed text selection anchored inside `row`
 * (PP-101 review): releasing a text-selection drag fires a `click`, which
 * must not also navigate the row away.
 */
export function hasSelectionInside(row: Element): boolean {
  const selection = window.getSelection?.()
  if (!selection || selection.isCollapsed) return false
  // Uma ponta basta: o arraste pode começar fora da linha e terminar nela.
  const inside = (node: Node | null) => node != null && row.contains(node)
  return inside(selection.anchorNode) || inside(selection.focusNode)
}

/**
 * The one guard every row/card handler (click, auxclick, middle mousedown)
 * runs before acting, so they never drift apart — see `isInteractiveTarget`
 * and `hasSelectionInside` above for the two things it checks.
 */
export function shouldHandleRowEvent(
  event: React.MouseEvent<Element>,
  { ignoreSelection = false }: { ignoreSelection?: boolean } = {},
): boolean {
  const row = event.currentTarget
  if (!row.contains(event.target as Node)) return false
  if (isInteractiveTarget(row, event)) return false
  return ignoreSelection || !hasSelectionInside(row)
}
