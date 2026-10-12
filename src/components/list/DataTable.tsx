import { useMemo } from 'react'
import type { MouseEvent } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { flexRender, type RowData } from '@tanstack/react-table'
import {
  getCoreRowModel,
  useLegacyTable as useReactTable,
  type LegacyColumnDef as ColumnDef,
} from '@tanstack/react-table/legacy'
import type { ListState } from '../../hooks/use-list-state'
import { PaginationControl } from '../common/PaginationControl'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'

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

/**
 * Só o clique simples "abre" a linha. Terminar uma seleção de texto (copiar o
 * nome) também dispara `click` no `mouseup`; Ctrl/Cmd/Shift+clique e o botão
 * do meio são de "abrir em outra aba", que a linha não sabe fazer — para isso
 * existe o link dentro da linha.
 */
function isOpenRowClick(e: MouseEvent): boolean {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return false
  return !window.getSelection()?.toString()
}

export interface DataTableProps<T extends RowData> {
  columns: ColumnDef<T, unknown>[]
  data: T[]
  total: number
  list: ListState
  isPending: boolean
  isError: boolean
  onRetry(): void
  /** Torna a linha clicável (a navegação para o detalhe). */
  onRowClick?: (row: T) => void
  emptyMessage: string
  minWidth?: string
}

export function DataTable<T extends RowData>({
  columns,
  data,
  total,
  list,
  isPending,
  isError,
  onRetry,
  onRowClick,
  emptyMessage,
  minWidth = 'min-w-[900px]',
}: DataTableProps<T>) {
  const { can } = usePermission()
  // Memoizado: um array novo a cada render faria o useReactTable refazer o
  // modelo de colunas (e anularia a memoização das colunas de quem chama).
  const allowedColumns = useMemo(
    () =>
      columns.filter((column) => {
        const meta = column.meta as ColumnMeta | undefined
        return !meta?.requires || can(meta.requires)
      }),
    [columns, can],
  )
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
                        onClick={
                          onRowClick
                            ? (e) => {
                                if (isOpenRowClick(e)) onRowClick(row.original)
                              }
                            : undefined
                        }
                        className={`hover:bg-primary/5 transition-colors ${
                          onRowClick ? 'cursor-pointer' : ''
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
