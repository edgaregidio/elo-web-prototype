import { useEffect, useMemo } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { flexRender, type RowData } from '@tanstack/react-table'
import {
  getCoreRowModel,
  useLegacyTable as useReactTable,
  type LegacyColumnDef as ColumnDef,
} from '@tanstack/react-table/legacy'
import { Link, useNavigate } from 'react-router-dom'
import type { ListState } from '../../hooks/use-list-state'
import { PaginationControl } from '../common/PaginationControl'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'
import { type ListId } from './list-ids'
import { useListPreferences } from '../../hooks/use-list-preferences'
import { useMediaQuery } from '../../hooks/use-media-query'
import { mergeColumnPreference } from './merge-column-preference'
import { ColumnsPopover } from './ColumnsPopover'
import { shouldHandleRowEvent } from './row-interaction'
import { ListCard } from './ListCard'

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
  /**
   * The cell renders its own interactive content (checkbox, button, link...).
   * Such a column never hosts the row's `<Link>` (see `getRowHref`): nesting
   * interactive content inside an `<a>` is invalid HTML and a click on it
   * would also follow the link.
   */
  interactive?: boolean
  /** Excluded from the column picker's checkboxes — always visible, PP-468. */
  essential?: boolean
  /**
   * Rótulo no seletor "Colunas" (PP-468) quando o `header` não é um texto
   * (ex.: o checkbox de "selecionar todos") — sem isto o seletor mostraria o
   * `id` cru da coluna.
   */
  label?: string
  /**
   * Papel do campo no modo card (PP-469). Sem isto definido, vira
   * 'secondary' — nenhuma coluna some do card por omissão, só muda o
   * destaque visual. Exatamente UMA coluna por lista deveria ser 'title';
   * se nenhuma for, `ListCard` cai no mesmo fallback que `getRowHref` já
   * usa para a coluna do Link (primeira coluna visível não-interativa).
   */
  cardRole?: 'title' | 'highlight' | 'secondary' | 'actions'
  /**
   * Prioridade visual em telas estreitas (PP-470). Sem isto definido, vira
   * 'medium'. `essential` sempre vence: uma coluna essencial nunca some,
   * seja qual for sua `priority` (ou a ausência dela).
   */
  priority?: 'high' | 'medium' | 'low'
}

/** `essential` always wins (PP-468's own invariant extended to width, not just the column picker). Unset `priority` behaves as `'medium'`. */
function priorityClassFor(meta: ColumnMeta | undefined): string {
  if (meta?.essential) return ''
  switch (meta?.priority ?? 'medium') {
    case 'low':
      return 'hidden lg:table-cell'
    case 'medium':
      return 'hidden md:table-cell'
    default:
      return ''
  }
}

export interface DataTableProps<T extends RowData> {
  columns: ColumnDef<T, unknown>[]
  listId: ListId
  data: T[]
  total: number
  list: ListState
  isPending: boolean
  isError: boolean
  onRetry(): void
  emptyMessage: string
  minWidth?: string
  /**
   * Row click handler. Without `getRowHref` it is the row's action — mouse
   * only: in this mode the row is not keyboard-focusable (use `getRowHref`
   * when keyboard access is needed). With `getRowHref` it is a notification
   * (e.g. tracking) called right before the row navigates — on a click
   * anywhere in the row, Ctrl/Cmd/middle-click, or the Link cell itself.
   */
  onRowClick?: (row: T) => void
  /**
   * Renders a real react-router `<Link>` to `getRowHref(row)` inside one
   * cell of the row — the first (left-most) visible column not marked
   * `meta.interactive` by default, or `rowLinkColumnId` when given. The
   * `<tr>` itself keeps plain table semantics (no `role`/`tabIndex` —
   * PP-101 review, I1/I2): the Link supplies native Enter,
   * Ctrl/Cmd/Shift/middle-click, "open in new tab", status-bar URL and
   * focus ring for free. A mouse click anywhere else in
   * the row also navigates in-app (Ctrl/Cmd/middle-click there open a new
   * tab too, mirroring the Link), so the whole row still feels clickable;
   * clicks that land on the Link itself are left to the Link (no double
   * navigation). `getRowHref(row)` is used as-is — no `?empresa` is added
   * here; `WorkContextProvider` restores it on arrival (PP-101, revisão
   * #88, achado 7 do round 2).
   *
   * Trade-off conhecido (achado 7 do round 3): um duplo clique para
   * selecionar uma palavra numa célula comum (não a do Link) navega no
   * primeiro `click`, antes de a seleção existir — a guarda de seleção só
   * cobre o arraste, não esse gesto. Aceito deliberadamente: adiar a
   * navegação do clique simples até passar a janela de duplo clique
   * atrasaria TODA navegação por clique simples, para um ganho que só
   * importa em colunas com texto longo o bastante para valer copiar.
   */
  getRowHref?: (row: T) => string
  /**
   * Column hosting the `<Link>` cell when `getRowHref` is set. Defaults to
   * the first visible column not marked `meta.interactive`. When the id is
   * not among the visible columns (e.g. removed by `meta.requires`) or
   * points to an interactive column, the default is used instead — so the
   * row never loses its keyboard-reachable Link — and a warning is logged
   * in development.
   */
  rowLinkColumnId?: string
  /**
   * Repassado como `meta` do `useReactTable` — o jeito do próprio react-table
   * de uma célula ler dado que muda a cada clique (ex.: uma seleção) sem
   * ganhar uma referência nova a cada render. `columns` é memoizado por quem
   * chama; se um `cell`/`header` fechasse sobre esse dado diretamente, cada
   * mudança criaria uma função nova e o react-table trataria a célula como um
   * componente diferente — remontando a linha inteira (foco e estado do
   * `<input>` se perdem). Lido como `table.options.meta` dentro do `cell`.
   */
  tableMeta?: unknown
}

export function DataTable<T extends RowData>({
  columns,
  listId,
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
  rowLinkColumnId,
  tableMeta,
}: DataTableProps<T>) {
  const { can } = usePermission()
  const navigate = useNavigate()
  const isClickableRow = Boolean(getRowHref) || Boolean(onRowClick)

  // Mouse-only (I2): the row is no longer a keyboard target once the Link
  // cell carries that responsibility, so there is no keydown handler here.
  // With `getRowHref`, `onRowClick` is an extra notification (e.g. tracking)
  // that runs BEFORE navigating, on every row activation: a click on any
  // cell, Ctrl/Cmd/middle-click, and the Link cell itself (PP-101, revisão #88).
  // Without `getRowHref`, there is no link to open in another tab, so a
  // non-primary button or a modifier key means "do nothing" instead.
  const handleRowClick =
    (original: T, href: string | undefined) => (event: React.MouseEvent<HTMLTableRowElement>) => {
      const hasModifier = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
      // `ignoreSelection` quando há modificador (PP-101, revisão #88, achado
      // 1 do round 3): o próprio `mousedown` com Shift (todos os navegadores)
      // ou Ctrl (Firefox, seleção de célula) muda a seleção ANTES deste
      // `click` rodar, então checar a seleção aqui sem essa ressalva
      // engolia o próprio gesto que deveria abrir nova aba.
      if (!shouldHandleRowEvent(event, { ignoreSelection: hasModifier })) return
      if (!href) {
        if (event.button !== 0 || hasModifier) return
        onRowClick?.(original)
        return
      }
      onRowClick?.(original)
      // `shiftKey` ao lado de `ctrlKey`/`metaKey`, mas não `altKey` (PP-101,
      // revisão #88, achado 3 do round 2 e achado 2 do round 3): no Link da
      // própria célula, Shift+clique abre uma janela nova (comportamento
      // nativo do navegador) — sem isto, o resto da linha navegava na MESMA
      // aba para o mesmo gesto. Já Alt+clique não abre aba em nenhum `<a>`
      // nativo (baixa o destino, ou não faz nada especial), então incluí-lo
      // aqui divergia do Link que o resto da linha espelha.
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        window.open(href, '_blank', 'noopener')
        return
      }
      navigate(href)
    }

  const handleRowAuxClick =
    (original: T, href: string) => (event: React.MouseEvent<HTMLTableRowElement>) => {
      if (event.button !== 1 || !shouldHandleRowEvent(event, { ignoreSelection: true })) return
      onRowClick?.(original)
      window.open(href, '_blank', 'noopener')
    }

  // Middle-click's default action is autoscroll; without preventing it here
  // the browser starts autoscroll an instant before `auxclick` opens the tab.
  const handleRowMouseDown = (event: React.MouseEvent<HTMLTableRowElement>) => {
    if (event.button !== 1 || !shouldHandleRowEvent(event, { ignoreSelection: true })) return
    event.preventDefault()
  }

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

  const {
    columnOrder: savedOrder,
    hiddenColumns: savedHidden,
    viewMode: rawViewMode,
    setPreference,
    resetToDefault,
  } = useListPreferences(listId)
  const essentialIds = useMemo(
    () =>
      allowedColumns
        .filter((c) => (c.meta as ColumnMeta | undefined)?.essential)
        .map((c) => c.id as string),
    [allowedColumns],
  )
  const { columnOrder, columnVisibility } = useMemo(
    () =>
      mergeColumnPreference({
        authoredIds: allowedColumns.map((c) => c.id as string),
        essentialIds,
        saved:
          savedOrder !== undefined
            ? { columnOrder: savedOrder, hiddenColumns: savedHidden }
            : undefined,
      }),
    [allowedColumns, essentialIds, savedOrder, savedHidden],
  )
  // Reused by the "Colunas" popover's `hiddenColumns` prop AND the
  // table/cards toggle handlers below (PP-469) — computed once so both
  // reflect the SAME already-merged (possibly still-optimistic) value.
  const hiddenColumnIds = Object.keys(columnVisibility).filter(
    (id) => columnVisibility[id] === false,
  )

  // Abaixo de 640px (Tailwind `sm`), cai pra cards quando o usuário NUNCA
  // escolheu um modo pra esta lista (PP-470) — uma escolha explícita
  // (`rawViewMode` definido) vale em qualquer largura, mesmo <640px.
  const isSmallScreen = useMediaQuery('(max-width: 639px)')
  const effectiveViewMode: 'table' | 'cards' = rawViewMode ?? (isSmallScreen ? 'cards' : 'table')

  const table = useReactTable({
    data,
    columns: allowedColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    state: { columnOrder, columnVisibility },
    // `tableMeta` é `unknown` de propósito (ver `DataTableProps.tableMeta`):
    // o shape é de quem chama, não de `DataTable`.
    meta: tableMeta as any,
  })

  // Column hosting the row's `<Link>` (PP-101, revisão #88): the requested
  // one when it is visible and not interactive, else the first visible
  // non-interactive column — never silently no Link at all.
  const linkColumn = ((): { id: string | undefined; fallbackFrom: string | undefined } => {
    if (!getRowHref) return { id: undefined, fallbackFrom: undefined }
    const visible = table.getVisibleLeafColumns()
    const isEligible = (column: (typeof visible)[number]) =>
      !(column.columnDef.meta as ColumnMeta | undefined)?.interactive
    const requested = rowLinkColumnId
      ? visible.find((column) => column.id === rowLinkColumnId)
      : undefined
    if (requested && isEligible(requested)) return { id: requested.id, fallbackFrom: undefined }
    return { id: visible.find(isEligible)?.id, fallbackFrom: rowLinkColumnId }
  })()

  useEffect(() => {
    if (!import.meta.env.DEV || !linkColumn.fallbackFrom) return
    console.warn(
      `DataTable: rowLinkColumnId "${linkColumn.fallbackFrom}" não está entre as colunas ` +
        `visíveis (ou é interativa); o Link da linha foi para "${linkColumn.id ?? 'nenhuma'}".`,
    )
  }, [linkColumn.fallbackFrom, linkColumn.id])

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
            className="mt-3 text-sm font-semibold text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 gap-y-2 px-6 py-3">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-full border border-border p-0.5">
                <button
                  type="button"
                  aria-pressed={effectiveViewMode === 'table'}
                  onClick={() =>
                    setPreference({
                      columnOrder,
                      hiddenColumns: hiddenColumnIds,
                      viewMode: 'table',
                    })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    effectiveViewMode === 'table'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-base'
                  }`}
                >
                  Tabela
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveViewMode === 'cards'}
                  onClick={() =>
                    setPreference({
                      columnOrder,
                      hiddenColumns: hiddenColumnIds,
                      viewMode: 'cards',
                    })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    effectiveViewMode === 'cards'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-base'
                  }`}
                >
                  Cards
                </button>
              </div>
              {effectiveViewMode === 'cards' && (
                <select
                  aria-label="Ordenar por"
                  value={(list.sort ?? '').replace(/^-/, '')}
                  onChange={(event) => {
                    if (event.target.value) list.toggleSort(event.target.value)
                  }}
                  className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-text-muted"
                >
                  <option value="">Ordenar por…</option>
                  {allowedColumns
                    .filter((c) => (c.meta as ColumnMeta | undefined)?.sortKey)
                    .map((c) => {
                      const meta = c.meta as ColumnMeta
                      const key = meta.sortKey as string
                      return (
                        <option key={key} value={key}>
                          {meta.label ?? (typeof c.header === 'string' ? c.header : key)}
                        </option>
                      )
                    })}
                </select>
              )}
            </div>
            <ColumnsPopover
              columns={allowedColumns.map((c) => {
                const meta = c.meta as ColumnMeta | undefined
                return {
                  id: c.id as string,
                  label:
                    meta?.label ?? (typeof c.header === 'string' ? c.header : (c.id as string)),
                  essential: Boolean(meta?.essential),
                }
              })}
              columnOrder={columnOrder}
              hiddenColumns={hiddenColumnIds}
              // O popover só conhece colunas: repassamos `rawViewMode` (o valor
              // explícito salvo, não o `effectiveViewMode` calculado pelo
              // dispositivo) pra não sobrescrever a preferência do usuário.
              // `effectiveViewMode` em telas largas é sempre 'table' mesmo sem
              // escolha explícita — gravar isso faria qualquer edição de
              // colunas em desktop travar o celular do mesmo usuário em modo
              // tabela pra sempre, perdendo o fallback automático de cards
              // abaixo de 640px (PP-470). Quando `rawViewMode` já é um valor
              // explícito (usuário usou o toggle Tabela/Cards alguma vez),
              // ele é repassado normalmente — o fix original do PP-469
              // (editar colunas em modo cards revertia a preferência salva pra
              // tabela) continua coberto.
              onChange={(next) => setPreference({ ...next, viewMode: rawViewMode })}
              onReset={resetToDefault}
            />
          </div>
          {effectiveViewMode === 'cards' ? (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {isPending
                ? Array.from({ length: 6 }, (_, i) => (
                    <div
                      key={i}
                      data-slot="card-skeleton"
                      className="rounded-2xl border border-border bg-card/40 p-4"
                    >
                      <div className="h-4 w-2/3 rounded-lg bg-border/60 animate-pulse" />
                      <div className="mt-2 h-3 w-full rounded-lg bg-border/40 animate-pulse" />
                      <div className="mt-1 h-3 w-1/2 rounded-lg bg-border/40 animate-pulse" />
                    </div>
                  ))
                : table
                    .getRowModel()
                    .rows.map((row) => (
                      <ListCard
                        key={row.id}
                        row={row}
                        onRowClick={onRowClick}
                        getRowHref={getRowHref}
                      />
                    ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={`w-full ${minWidth} text-left`}>
                <thead className="bg-page/60 border-b border-border">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => {
                        const meta = header.column.columnDef.meta as ColumnMeta | undefined
                        const sortKey = meta?.sortKey
                        const label = flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                        return (
                          <th
                            key={header.id}
                            className={`px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted ${
                              meta?.align === 'right' ? 'text-right' : ''
                            } ${priorityClassFor(meta)}`}
                          >
                            {sortKey ? (
                              <button
                                type="button"
                                onClick={() => list.toggleSort(sortKey)}
                                className="inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer hover:text-text-base transition-colors"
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
                          {/* As colunas visíveis (já ordenadas), não todas as
                            permitidas: uma coluna oculta pelo seletor não
                            pode ganhar célula no esqueleto. */}
                          {table.getVisibleLeafColumns().map((column) => {
                            const meta = column.columnDef.meta as ColumnMeta | undefined
                            return (
                              <td
                                key={column.id}
                                className={`px-6 py-5 ${meta?.align === 'right' ? 'text-right' : ''} ${priorityClassFor(meta)}`}
                              >
                                <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                              </td>
                            )
                          })}
                        </tr>
                      ))
                    : table.getRowModel().rows.map((row) => {
                        const href = getRowHref?.(row.original)
                        return (
                          <tr
                            key={row.id}
                            onClick={
                              isClickableRow ? handleRowClick(row.original, href) : undefined
                            }
                            onAuxClick={href ? handleRowAuxClick(row.original, href) : undefined}
                            onMouseDown={href ? handleRowMouseDown : undefined}
                            className={`hover:bg-primary/5 transition-colors ${
                              isClickableRow ? 'cursor-pointer' : ''
                            }`}
                          >
                            {row.getVisibleCells().map((cell) => {
                              const meta = cell.column.columnDef.meta as ColumnMeta | undefined
                              const content = flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )
                              // Só a célula do Link, e só com `href` definido — o teste
                              // estreita o tipo de volta pra `string | undefined` numa
                              // variável (PP-101, revisão #88, achado 8 do round 3), já
                              // que o estreitamento do `&&` acima se perde ao sair da
                              // expressão.
                              const linkHref =
                                href !== undefined && cell.column.id === linkColumn.id
                                  ? href
                                  : undefined
                              return (
                                <td
                                  key={cell.id}
                                  // `data-row-ignore` na própria `<td>`, não só no conteúdo da
                                  // célula (PP-101, revisão #88, achado 5 do round 2): o padding
                                  // da célula (`px-6 py-5`) é onde um clique perto do controle
                                  // interativo realmente cai, e um `data-row-ignore` só no
                                  // wrapper interno do conteúdo não cobre essa margem.
                                  data-row-ignore={meta?.interactive ? '' : undefined}
                                  className={`px-6 py-5 ${meta?.align === 'right' ? 'text-right' : ''} ${priorityClassFor(meta)}`}
                                >
                                  {linkHref ? (
                                    <Link
                                      to={linkHref}
                                      onClick={
                                        onRowClick ? () => onRowClick(row.original) : undefined
                                      }
                                      // Clique do meio não dispara `onClick` do React (PP-101,
                                      // revisão #88, achado 4 do round 2): sem isto, a notificação
                                      // de tracking sumia justo no gesto mais comum de "abrir em
                                      // nova aba", só na célula do Link — o resto da linha já
                                      // chama `onRowClick` no auxclick (`handleRowAuxClick`).
                                      onAuxClick={
                                        onRowClick
                                          ? (event) => {
                                              if (event.button === 1) onRowClick(row.original)
                                            }
                                          : undefined
                                      }
                                      className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                                    >
                                      {content}
                                    </Link>
                                  ) : (
                                    content
                                  )}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                </tbody>
              </table>
            </div>
          )}
          {!isPending && data.length === 0 && (
            <p className="p-10 text-center text-sm font-medium text-text-muted">{emptyMessage}</p>
          )}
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
