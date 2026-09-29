import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { flexRender, type RowData } from '@tanstack/react-table'
import {
  getCoreRowModel,
  useLegacyTable as useReactTable,
  type LegacyColumnDef as ColumnDef,
} from '@tanstack/react-table/legacy'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { ListState } from '../../hooks/use-list-state'
import { PaginationControl } from '../common/PaginationControl'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'
import { withCompany } from '../../features/context/with-company'

// Interactive descendants a row-link/row-click must ignore: their own
// handler runs instead of the row's (e.g. the "desativar" button inside a
// Partners row) and the row itself never navigates.
const INTERACTIVE_SELECTOR = 'button,a,input,select,textarea,[role=menuitem],[role=checkbox]'

function isInteractiveTarget(event: { target: EventTarget | null }): boolean {
  const target = event.target as Element | null
  return target?.closest(INTERACTIVE_SELECTOR) != null
}

// NOTE: `@tanstack/react-table` is on v9 in this repo (see package.json),
// whose native `useTable`/`ColumnDef<TFeatures, TData, TValue>` API is a
// ground-up rewrite (features registered via `tableFeatures()`, no
// `getCoreRowModel()` option, 3 generic params on `ColumnDef`). That would
// change the `columns: ColumnDef<T, unknown>[]` shape this component's
// consumers (Tasks 6-10) depend on. We use the official v8-compatibility
// bridge (`@tanstack/react-table/legacy`) instead, which keeps the familiar
// two-generic `ColumnDef<TData, TValue>` / `useReactTable(options)` shape
// while running on the v9 runtime. See the bundled migration guide at
// node_modules/@tanstack/react-table/skills/migrate-v8-to-v9/SKILL.md.
export type { ColumnDef }

/** Shape of the `meta` object columns may pass on their `ColumnDef`. */
export interface ColumnMeta {
  /** Renders a sort toggle in the header, wired to `list.toggleSort`. */
  sortKey?: string
  /** Right-aligns both the header and body cell (e.g. a trailing actions column). */
  align?: 'right'
  /** Hides confidential columns from users without this requirement. */
  requires?: PermissionRequirement
}

export interface DataTableProps<T extends RowData> {
  columns: ColumnDef<T, unknown>[]
  data: T[]
  total: number
  list: ListState
  isPending: boolean
  isError: boolean
  onRetry(): void
  emptyMessage: string
  minWidth?: string
  /** Row click handler when rows are not a link (no `getRowHref`). */
  onRowClick?: (row: T) => void
  /**
   * Turns each row into a real link to `getRowHref(row)`: `role="link"`,
   * keyboard-focusable, Enter/click navigate in-app, Ctrl/Cmd+click and
   * middle-click open a new tab. `?empresa=` from the current URL is kept
   * (PP-101, same pattern as SidebarLeft's `withCompany`).
   */
  getRowHref?: (row: T) => string
}

export function DataTable<T extends RowData>({
  columns,
  data,
  total,
  list,
  isPending,
  isError,
  onRetry,
  emptyMessage,
  minWidth = 'min-w-[900px]',
  onRowClick,
  getRowHref,
}: DataTableProps<T>) {
  const { can } = usePermission()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const companyId = searchParams.get('empresa')
  const isLinkRow = Boolean(getRowHref)
  const isClickableRow = isLinkRow || Boolean(onRowClick)

  const activateRow = (original: T, event: { ctrlKey: boolean; metaKey: boolean }) => {
    if (getRowHref) {
      const href = withCompany(getRowHref(original), companyId)
      if (event.ctrlKey || event.metaKey) {
        window.open(href, '_blank', 'noopener')
        return
      }
      navigate(href)
      return
    }
    onRowClick?.(original)
  }

  const handleRowClick = (original: T) => (event: React.MouseEvent<HTMLTableRowElement>) => {
    if (isInteractiveTarget(event)) return
    activateRow(original, event)
  }

  const handleRowAuxClick = (original: T) => (event: React.MouseEvent<HTMLTableRowElement>) => {
    if (event.button !== 1) return
    if (isInteractiveTarget(event)) return
    if (!getRowHref) return
    const href = withCompany(getRowHref(original), companyId)
    window.open(href, '_blank', 'noopener')
  }

  const handleRowKeyDown = (original: T) => (event: React.KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== 'Enter') return
    if (isInteractiveTarget(event)) return
    activateRow(original, event)
  }
  const allowedColumns = columns.filter((column) => {
    const meta = column.meta as ColumnMeta | undefined
    return !meta?.requires || can(meta.requires)
  })
  const table = useReactTable({
    data,
    columns: allowedColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
  })

  const sortIndicator = (key: string) => {
    if (list.sort === key) return <ChevronUp size={14} />
    if (list.sort === `-${key}`) return <ChevronDown size={14} />
    return <ChevronsUpDown size={14} className="opacity-40" />
  }

  return (
    <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
      {isError ? (
        <div className="p-10 text-center">
          <p className="text-sm font-bold text-red-500">Não foi possível carregar a lista.</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 text-sm font-black text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className={`w-full ${minWidth} text-left`}>
              <thead className="bg-page/60 border-b border-border">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const meta = header.column.columnDef.meta as ColumnMeta | undefined
                      const sortKey = meta?.sortKey
                      const label = flexRender(header.column.columnDef.header, header.getContext())
                      return (
                        <th
                          key={header.id}
                          className={`px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted ${
                            meta?.align === 'right' ? 'text-right' : ''
                          }`}
                        >
                          {sortKey ? (
                            <button
                              type="button"
                              onClick={() => list.toggleSort(sortKey)}
                              className="inline-flex items-center gap-1 uppercase tracking-widest cursor-pointer hover:text-text-base transition-colors"
                            >
                              {label} {sortIndicator(sortKey)}
                            </button>
                          ) : (
                            label
                          )}
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-border/60">
                {isPending
                  ? Array.from({ length: 6 }, (_, i) => (
                      <tr key={i} data-slot="skeleton-row">
                        {allowedColumns.map((column, j) => {
                          const meta = column.meta as ColumnMeta | undefined
                          return (
                            <td
                              key={j}
                              className={`px-6 py-5 ${meta?.align === 'right' ? 'text-right' : ''}`}
                            >
                              <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                            </td>
                          )
                        })}
                      </tr>
                    ))
                  : table.getRowModel().rows.map((row) => (
                      <tr
                        key={row.id}
                        role={isLinkRow ? 'link' : undefined}
                        tabIndex={isLinkRow ? 0 : undefined}
                        onClick={isClickableRow ? handleRowClick(row.original) : undefined}
                        onAuxClick={isLinkRow ? handleRowAuxClick(row.original) : undefined}
                        onKeyDown={isClickableRow ? handleRowKeyDown(row.original) : undefined}
                        className={`hover:bg-primary/5 transition-colors ${
                          isLinkRow
                            ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset'
                            : ''
                        }`}
                      >
                        {row.getVisibleCells().map((cell) => {
                          const meta = cell.column.columnDef.meta as ColumnMeta | undefined
                          return (
                            <td
                              key={cell.id}
                              className={`px-6 py-5 ${meta?.align === 'right' ? 'text-right' : ''}`}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
              </tbody>
            </table>
            {!isPending && data.length === 0 && (
              <p className="p-10 text-center text-sm font-bold text-text-muted">{emptyMessage}</p>
            )}
          </div>
          <PaginationControl
            total={total}
            page={list.page}
            limit={list.limit}
            onPageChange={list.setPage}
            onLimitChange={list.setLimit}
          />
        </>
      )}
    </div>
  )
}
