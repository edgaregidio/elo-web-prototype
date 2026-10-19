import { flexRender, type RowData } from '@tanstack/react-table'
import { type LegacyRow as Row } from '@tanstack/react-table/legacy'
import { useNavigate } from 'react-router-dom'
import type { ColumnMeta } from './DataTable'
import { shouldHandleRowEvent } from './row-interaction'

export interface ListCardProps<T extends RowData> {
  row: Row<T>
  onRowClick?: (row: T) => void
  getRowHref?: (row: T) => string
}

/**
 * One list row rendered as a card (PP-469) — the card layout of
 * `DataTable`'s table rows. Reads `row.getVisibleCells()`, the SAME cells
 * the table renders (already filtered by permission AND by the user's
 * column-visibility preference), so a column hidden via "Colunas" is hidden
 * here too with no extra logic. Title/highlight/secondary/actions placement
 * comes from each column's `meta.cardRole` (`DataTable`'s `ColumnMeta`);
 * unset defaults to `secondary` so nothing disappears by omission.
 *
 * The click handler below gates a PRIMARY click only (no middle-click/
 * auxclick support here, unlike `DataTable`'s full row — out of scope for
 * this task), so it calls `shouldHandleRowEvent(event)` with the default
 * `ignoreSelection: false`: a user who drags to select text and releases
 * must NOT have that release register as a click-to-navigate, and the
 * primary click's own `mousedown` already collapsed whatever selection
 * existed before `click` fires — checking selection here is exactly what
 * tells a selection-drag release apart from a real click.
 * (`ignoreSelection: true` is only for a non-primary release — e.g. a
 * middle-click/auxclick — because the middle button does not collapse an
 * existing selection the way the primary button's mousedown does, so a
 * selection left over from an earlier LEFT-button drag would otherwise
 * wrongly block every middle-click on a row/card; middle-click never ends a
 * drag of its own, so it has nothing of its own to guard against. Not this
 * component's concern since it has no auxclick handler.)
 */
export function ListCard<T extends RowData>({ row, onRowClick, getRowHref }: ListCardProps<T>) {
  const navigate = useNavigate()
  const href = getRowHref?.(row.original)
  const cells = row.getVisibleCells()
  const metaOf = (cell: (typeof cells)[number]) => cell.column.columnDef.meta as ColumnMeta | undefined

  const titleCells = cells.filter((cell) => metaOf(cell)?.cardRole === 'title')
  // Sem coluna `title`: a primeira célula visível e não-interativa vira o
  // título — a mesma regra de fallback que `DataTable` já usa pra escolher
  // a célula do Link (PP-101). Essa célula de fallback pode ter qualquer
  // `cardRole` (ou nenhum) já que não foi escolhida por isso — por exemplo
  // a primeira coluna não-interativa pode estar tagueada `'highlight'` ou
  // `'actions'`. Por isso todo filtro abaixo exclui `title?.id`: sem essa
  // exclusão, essa célula renderizaria duas vezes — uma no slot de título,
  // outra na seção do seu próprio `cardRole`.
  const title = titleCells[0] ?? cells.find((cell) => !metaOf(cell)?.interactive)
  const highlightCells = cells.filter(
    (cell) => metaOf(cell)?.cardRole === 'highlight' && cell.id !== title?.id,
  )
  const actionCells = cells.filter(
    (cell) => metaOf(cell)?.cardRole === 'actions' && cell.id !== title?.id,
  )
  const secondaryCells = cells.filter((cell) => {
    const role = metaOf(cell)?.cardRole
    return (role === undefined || role === 'secondary') && cell.id !== title?.id
  })

  const isClickable = Boolean(onRowClick) || Boolean(href)
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!shouldHandleRowEvent(event)) return
    onRowClick?.(row.original)
    if (href) navigate(href)
  }

  return (
    <div
      onClick={isClickable ? handleClick : undefined}
      className={`rounded-2xl border border-border bg-card/40 p-4 ${isClickable ? 'cursor-pointer hover:bg-primary/5 transition-colors' : ''}`}
    >
      {title && (
        <div className="text-sm font-black text-text-base">
          {flexRender(title.column.columnDef.cell, title.getContext())}
        </div>
      )}
      {highlightCells.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-2 text-sm font-bold text-text-base">
          {highlightCells.map((cell) => (
            <span key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
          ))}
        </div>
      )}
      {secondaryCells.length > 0 && (
        <div className="mt-2 space-y-1 text-xs text-text-muted">
          {secondaryCells.map((cell) => (
            <div key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
          ))}
        </div>
      )}
      {actionCells.length > 0 && (
        <div className="mt-3 flex justify-end gap-2" data-row-ignore="">
          {actionCells.map((cell) => (
            <span key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
          ))}
        </div>
      )}
    </div>
  )
}
