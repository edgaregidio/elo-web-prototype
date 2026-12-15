import { flexRender, type RowData } from '@tanstack/react-table'
import { type LegacyRow as Row } from '@tanstack/react-table/legacy'
import { Link, useNavigate } from 'react-router-dom'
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
 * Navigation mirrors `DataTable`'s rows (PP-469, revisão final): with
 * `getRowHref`, the title is a real react-router `<Link>` — native Tab/Enter,
 * middle-click and Ctrl/Cmd/Shift-click "open in new tab" for free; the
 * card's own click handler leaves clicks on that Link alone (it is an
 * interactive descendant for `shouldHandleRowEvent`). A click anywhere else
 * on the card navigates in-app, or opens a new tab with Ctrl/Cmd/Shift, like
 * the table row does. Without `getRowHref` (`onRowClick`-only lists), a
 * non-primary button or a modifier key means "do nothing" — there is no link
 * to open elsewhere. No auxclick handler on the card itself: middle-click is
 * covered by the title Link.
 *
 * The click handler calls `shouldHandleRowEvent(event)` with the default
 * `ignoreSelection: false` for a plain click (a text-selection drag's release
 * must not navigate), and `ignoreSelection: true` when a modifier is held —
 * the same reasoning `DataTable.handleRowClick` documents (Shift/Ctrl
 * mousedown changes the selection before `click` fires).
 *
 * Interactive cells (`meta.interactive`, e.g. a selection checkbox) are
 * always rendered in the `data-row-ignore` actions area, whatever their
 * `cardRole` — the card-mode counterpart of the `data-row-ignore` `<td>` in
 * table mode (PP-101): a click near the control must not navigate.
 */
export function ListCard<T extends RowData>({ row, onRowClick, getRowHref }: ListCardProps<T>) {
  const navigate = useNavigate()
  const href = getRowHref?.(row.original)
  const cells = row.getVisibleCells()
  const metaOf = (cell: (typeof cells)[number]) =>
    cell.column.columnDef.meta as ColumnMeta | undefined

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
  const isInteractive = (cell: (typeof cells)[number]) => Boolean(metaOf(cell)?.interactive)
  // Célula interativa (ex.: checkbox de seleção da FinanceQueue) vai SEMPRE
  // pra área protegida por `data-row-ignore`, seja qual for o `cardRole` —
  // o equivalente do `data-row-ignore` na `<td>` do modo tabela (PP-101):
  // um clique perto do controle (não exatamente nele) não pode navegar.
  const highlightCells = cells.filter(
    (cell) =>
      metaOf(cell)?.cardRole === 'highlight' && !isInteractive(cell) && cell.id !== title?.id,
  )
  const actionCells = cells.filter(
    (cell) =>
      (metaOf(cell)?.cardRole === 'actions' || isInteractive(cell)) && cell.id !== title?.id,
  )
  const secondaryCells = cells.filter((cell) => {
    const role = metaOf(cell)?.cardRole
    return (
      (role === undefined || role === 'secondary') && !isInteractive(cell) && cell.id !== title?.id
    )
  })
  // Mesmo rótulo que o seletor "Colunas" usa (sem o fallback pro `id` cru):
  // um header não-texto sem `meta.label` fica só com o valor.
  const labelOf = (cell: (typeof cells)[number]) =>
    metaOf(cell)?.label ??
    (typeof cell.column.columnDef.header === 'string' ? cell.column.columnDef.header : undefined)

  // O Link só no título não-interativo (nunca checkbox dentro de `<a>`).
  const titleHref = href !== undefined && title && !isInteractive(title) ? href : undefined

  const isClickable = Boolean(onRowClick) || Boolean(href)
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const hasModifier = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
    if (!shouldHandleRowEvent(event, { ignoreSelection: hasModifier })) return
    if (!href) {
      // Sem link pra abrir em outra aba: modificador ou botão não-primário
      // não faz nada (mesma regra de `DataTable.handleRowClick`).
      if (event.button !== 0 || hasModifier) return
      onRowClick?.(row.original)
      return
    }
    onRowClick?.(row.original)
    // Ctrl/Cmd/Shift abrem nova aba, como o Link do título (e a linha da
    // tabela) fariam; Alt não — ver `DataTable.handleRowClick`.
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      window.open(href, '_blank', 'noopener')
      return
    }
    navigate(href)
  }

  return (
    <div
      onClick={isClickable ? handleClick : undefined}
      className={`rounded-2xl border border-border bg-card/40 p-4 ${isClickable ? 'cursor-pointer hover:bg-primary/5 transition-colors' : ''}`}
    >
      {title && (
        <div className="text-sm font-semibold text-text-base">
          {titleHref ? (
            <Link
              to={titleHref}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              // Clique do meio não dispara `onClick` do React — mesma
              // notificação que o Link da tabela faz no auxclick.
              onAuxClick={
                onRowClick
                  ? (event) => {
                      if (event.button === 1) onRowClick(row.original)
                    }
                  : undefined
              }
              className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {flexRender(title.column.columnDef.cell, title.getContext())}
            </Link>
          ) : (
            flexRender(title.column.columnDef.cell, title.getContext())
          )}
        </div>
      )}
      {highlightCells.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-2 text-sm font-semibold text-text-base">
          {highlightCells.map((cell) => (
            <span key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
          ))}
        </div>
      )}
      {secondaryCells.length > 0 && (
        <div className="mt-2 space-y-1 text-xs text-text-muted">
          {secondaryCells.map((cell) => {
            const label = labelOf(cell)
            return (
              <div key={cell.id} className="flex items-baseline gap-1.5">
                {label !== undefined && (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider">
                    {label}
                  </span>
                )}
                <span className="min-w-0">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </span>
              </div>
            )
          })}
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
