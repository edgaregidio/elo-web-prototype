export interface MergeInput {
  /** The page's authored column ids, in authored order, AFTER the existing permission filter (`allowedColumns`) already ran. */
  authoredIds: string[]
  /** Ids marked `meta.essential` among `authoredIds`. */
  essentialIds: string[]
  saved: { columnOrder: string[]; hiddenColumns: string[] } | undefined
}

export interface MergeResult {
  columnOrder: string[]
  /** Only `false` entries — TanStack defaults an unlisted id to visible. */
  columnVisibility: Record<string, boolean>
}

/**
 * Reconciles a saved preference with the page's CURRENT column set (PP-468).
 * Pure, no network, no React — the one place this reconciliation happens, so
 * `DataTable` and any future caller never re-derive it differently.
 */
export function mergeColumnPreference({
  authoredIds,
  essentialIds,
  saved,
}: MergeInput): MergeResult {
  const essential = new Set(essentialIds)
  const authored = new Set(authoredIds)

  if (!saved) {
    return { columnOrder: [...authoredIds], columnVisibility: {} }
  }

  // Keep only ids that still exist among the current authored (permission-filtered) columns.
  const kept = saved.columnOrder.filter((id) => authored.has(id))
  // Any essential id missing from `kept` (removed by a stale save, or newly
  // marked essential after the save) is re-added so it is never lost.
  for (const id of essentialIds) {
    if (!kept.includes(id)) kept.push(id)
  }
  // Any authored id the saved order never mentions (a column added since the
  // save) is appended at the end, in its authored relative order.
  for (const id of authoredIds) {
    if (!kept.includes(id)) kept.push(id)
  }

  const columnVisibility: Record<string, boolean> = {}
  for (const id of saved.hiddenColumns) {
    if (essential.has(id)) continue
    if (!authored.has(id)) continue
    columnVisibility[id] = false
  }

  return { columnOrder: kept, columnVisibility }
}
