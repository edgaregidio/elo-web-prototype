# Voucher-Web Lists & Filters Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the five copy-pasted list pages with a shared, URL-synced, debounced, sortable table + filter layer (TanStack Table, server-driven).

**Architecture:** A `useListState` hook owns search/filters/sort/page/limit in the URL query string (debounced search, auto page-reset). A thin `DataTable` wraps `@tanstack/react-table` in fully-manual (server-side) mode and renders the app's existing Tailwind look with skeleton/error/empty states and clickable sort headers. A `ListToolbar` renders search + quick-filter slot + a collapsible advanced panel with removable chips. Pages shrink to column defs + filter config; all mutations/modals on each page stay untouched.

**Tech Stack:** React 19, Vite, Tailwind 4 (custom tokens: `bg-card`, `bg-page`, `bg-input`, `border-border`, `text-text-base`, `text-text-muted`, `primary`), TanStack Query v5, react-router-dom v7, vitest + @testing-library/react. Package manager: **npm** (repo has `package-lock.json`).

**Spec:** `docs/superpowers/specs/2026-08-25-lists-filters-redesign-design.md`

## Global Constraints

- Integration branch is **`develop`** (GitHub default is `main` — `gh pr create` must pass `--base develop`).
- Gate per task: `npm run lint && npm test`; full gate at the end adds `npm run build`.
- New dependency allowed: `@tanstack/react-table` only.
- Server does all filtering/sorting/paging — never filter or sort fetched arrays in JS.
- Every existing mutation, modal, permission check (`usePermission`, `Can`) and API function stays behaviorally unchanged.
- Backend `sort` format: `key` = asc, `-key` = desc. Sort whitelist per endpoint (400 outside it): vouchers `issuedAt|code|status`; beneficiaries `name|createdAt`; benefits `name|valueTierCents|createdAt`; users `login|name|createdAt`; establishments `name|city|createdAt`.
- The backend search improvements land separately (companion plan in pagana-catalog-apps); this frontend works against today's API too.

---

### Task 1: Dependency + shared formatters

**Files:**

- Modify: `package.json` (via `npm install @tanstack/react-table`)
- Create: `src/lib/format.ts`
- Test: `src/lib/format.test.ts`

**Interfaces:**

- Produces: `formatDate(iso?: string | null): string` ("25/08/2026" or "—"), `formatDateTime(iso?: string | null): string` ("25/08/2026 - 14:30" or "—"), `formatCentsBRL(cents?: number | null): string` ("R$ 150,00" or "—").

- [ ] **Step 1:** `npm install @tanstack/react-table`

- [ ] **Step 2: Write the failing test** — `src/lib/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { formatCentsBRL, formatDate, formatDateTime } from './format'

describe('format', () => {
  it('formats an ISO date as pt-BR', () => {
    expect(formatDate('2026-08-25T12:00:00Z')).toBe('25/08/2026')
  })
  it('renders — for empty dates', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime(undefined)).toBe('—')
  })
  it('formats a date-time with time', () => {
    expect(formatDateTime('2026-08-25T15:30:00-03:00')).toMatch(/^25\/08\/2026 - \d{2}:\d{2}$/)
  })
  it('formats cents as BRL and — for null', () => {
    expect(formatCentsBRL(15000).replace(/ /g, ' ')).toBe('R$ 150,00')
    expect(formatCentsBRL(null)).toBe('—')
  })
})
```

- [ ] **Step 3:** Run `npm test -- format` → FAIL (module missing).

- [ ] **Step 4: Implement** — `src/lib/format.ts` (lifted from `Vouchers.tsx`'s local helpers so behavior is identical):

```ts
export function formatDate(iso?: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const dateStr = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timeStr = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return `${dateStr} - ${timeStr}`
}

export function formatCentsBRL(cents?: number | null): string {
  if (cents === null || cents === undefined) return '—'
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}
```

- [ ] **Step 5:** `npm test -- format` → PASS. Commit:

```bash
git add package.json package-lock.json src/lib/format.ts src/lib/format.test.ts
git commit -m "feat: shared pt-BR formatters and @tanstack/react-table dependency"
```

---

### Task 2: `useDebouncedValue`

**Files:**

- Create: `src/hooks/use-debounced-value.ts`
- Test: `src/hooks/use-debounced-value.test.ts`

**Interfaces:**

- Produces: `useDebouncedValue<T>(value: T, delayMs?: number): T` (default 350ms).

- [ ] **Step 1: Failing test:**

```ts
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebouncedValue } from './use-debounced-value'

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('only exposes the new value after the delay', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 350), {
      initialProps: { v: 'a' },
    })
    rerender({ v: 'ab' })
    expect(result.current).toBe('a')
    act(() => vi.advanceTimersByTime(350))
    expect(result.current).toBe('ab')
  })

  it('restarts the timer on every keystroke', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 350), {
      initialProps: { v: 'a' },
    })
    rerender({ v: 'ab' })
    act(() => vi.advanceTimersByTime(200))
    rerender({ v: 'abc' })
    act(() => vi.advanceTimersByTime(200))
    expect(result.current).toBe('a')
    act(() => vi.advanceTimersByTime(150))
    expect(result.current).toBe('abc')
  })
})
```

- [ ] **Step 2:** `npm test -- use-debounced-value` → FAIL.

- [ ] **Step 3: Implement:**

```ts
import { useEffect, useState } from 'react'

export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}
```

- [ ] **Step 4:** PASS → commit `feat: useDebouncedValue hook`.

---

### Task 3: `useListState` — URL-synced list state

**Files:**

- Create: `src/hooks/use-list-state.ts`
- Test: `src/hooks/use-list-state.test.tsx`

**Interfaces:**

- Consumes: `useSearchParams` (react-router-dom), `useDebouncedValue` (Task 2).
- Produces:

```ts
export interface UseListStateConfig {
  /** Advanced/quick filter param names this page serializes to the URL. */
  filters: readonly string[]
  /** Params whose ABSENCE means this default (e.g. { status: 'AVAILABLE' }). */
  defaults?: Record<string, string>
  /** Filter names excluded from chips/activeFilterCount (quick filters). */
  quickFilters?: readonly string[]
  defaultSort?: string
  defaultLimit?: number // 10
}

export interface ListState {
  searchInput: string // immediate, for the input box
  setSearch(value: string): void
  filters: Record<string, string> // resolved (defaults applied)
  setFilter(name: string, value: string | null): void // null/'' removes
  clearAdvancedFilters(): void
  activeFilterCount: number // non-default, non-quick filters set
  sort: string | undefined
  toggleSort(key: string): void // none → key → -key → key
  page: number
  setPage(page: number): void
  limit: number
  setLimit(limit: number): void
  /** Debounced, ready for the API call + query key. */
  queryParams: Record<string, string | number>
}

export function useListState(config: UseListStateConfig): ListState
```

Behavior contract: all state lives in the URL (`useSearchParams` with `{ replace: true }`); `searchInput` is local for keystroke latency and its debounced value is written to `q`; any change to search/filters/sort removes the `page` param (back to 1); `queryParams` contains `limit`, `offset`, plus `search`, `sort` and each set filter only when non-empty — it is referentially stable via `useMemo` so it can be the React Query key.

- [ ] **Step 1: Failing tests** — `src/hooks/use-list-state.test.tsx`:

```tsx
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useListState } from './use-list-state'

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={['/vouchers']}>{children}</MemoryRouter>
)

const CONFIG = {
  filters: ['status', 'establishment'] as const,
  defaults: { status: 'AVAILABLE' },
  quickFilters: ['status'] as const,
  defaultSort: '-issuedAt',
  defaultLimit: 10,
}

describe('useListState', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts from defaults with page 1 and default sort', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    expect(result.current.page).toBe(1)
    expect(result.current.filters.status).toBe('AVAILABLE')
    expect(result.current.queryParams).toMatchObject({
      status: 'AVAILABLE',
      sort: '-issuedAt',
      limit: 10,
      offset: 0,
    })
    expect(result.current.queryParams.search).toBeUndefined()
  })

  it('debounces search into queryParams and resets the page', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => result.current.setPage(3))
    act(() => result.current.setSearch('maria'))
    expect(result.current.searchInput).toBe('maria')
    expect(result.current.queryParams.search).toBeUndefined()
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.queryParams.search).toBe('maria')
    expect(result.current.page).toBe(1)
  })

  it('toggleSort cycles key → -key → key', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => result.current.toggleSort('code'))
    expect(result.current.sort).toBe('code')
    act(() => result.current.toggleSort('code'))
    expect(result.current.sort).toBe('-code')
    act(() => result.current.toggleSort('code'))
    expect(result.current.sort).toBe('code')
  })

  it('counts only non-default, non-quick filters and clears them', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => result.current.setFilter('status', 'CONSUMED'))
    act(() => result.current.setFilter('establishment', 'abc-123'))
    expect(result.current.activeFilterCount).toBe(1) // status is quick
    act(() => result.current.clearAdvancedFilters())
    expect(result.current.filters.establishment).toBeUndefined()
    expect(result.current.filters.status).toBe('CONSUMED') // quick survives
  })

  it('setting a filter back to its default removes it from the URL', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => result.current.setFilter('status', 'AVAILABLE'))
    expect(result.current.activeFilterCount).toBe(0)
  })
})
```

- [ ] **Step 2:** `npm test -- use-list-state` → FAIL.

- [ ] **Step 3: Implement** — `src/hooks/use-list-state.ts`:

```ts
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDebouncedValue } from './use-debounced-value'

export interface UseListStateConfig {
  filters: readonly string[]
  defaults?: Record<string, string>
  quickFilters?: readonly string[]
  defaultSort?: string
  defaultLimit?: number
}

export interface ListState {
  searchInput: string
  setSearch(value: string): void
  filters: Record<string, string>
  setFilter(name: string, value: string | null): void
  clearAdvancedFilters(): void
  activeFilterCount: number
  sort: string | undefined
  toggleSort(key: string): void
  page: number
  setPage(page: number): void
  limit: number
  setLimit(limit: number): void
  queryParams: Record<string, string | number>
}

export function useListState(config: UseListStateConfig): ListState {
  const { filters: filterNames, defaults = {}, quickFilters = [] } = config
  const defaultLimit = config.defaultLimit ?? 10
  const [searchParams, setSearchParams] = useSearchParams()

  // Local echo of `q` so typing is immediate; the URL follows debounced.
  const [searchInput, setSearchInput] = useState(searchParams.get('q') ?? '')
  const debouncedSearch = useDebouncedValue(searchInput.trim())

  /** Every write goes through here: mutate a copy, drop `page` unless kept. */
  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, keepPage = false) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          mutate(next)
          if (!keepPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  useEffect(() => {
    update((next) => {
      if (debouncedSearch) next.set('q', debouncedSearch)
      else next.delete('q')
    })
  }, [debouncedSearch, update])

  const filters = useMemo(() => {
    const resolved: Record<string, string> = {}
    for (const name of filterNames) {
      const value = searchParams.get(name) ?? defaults[name]
      if (value) resolved[name] = value
    }
    return resolved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const setFilter = useCallback(
    (name: string, value: string | null) => {
      update((next) => {
        if (!value || value === defaults[name]) next.delete(name)
        else next.set(name, value)
      })
    },
    [update, defaults],
  )

  const clearAdvancedFilters = useCallback(() => {
    update((next) => {
      for (const name of filterNames) {
        if (!quickFilters.includes(name)) next.delete(name)
      }
    })
  }, [update, filterNames, quickFilters])

  const activeFilterCount = filterNames.filter(
    (name) =>
      !quickFilters.includes(name) &&
      searchParams.get(name) &&
      searchParams.get(name) !== defaults[name],
  ).length

  const sort = searchParams.get('sort') ?? config.defaultSort
  const toggleSort = useCallback(
    (key: string) => {
      update((next) => {
        const current = next.get('sort') ?? config.defaultSort
        next.set('sort', current === key ? `-${key}` : key)
      })
    },
    [update, config.defaultSort],
  )

  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1)
  const setPage = useCallback(
    (value: number) => update((next) => next.set('page', String(value)), true),
    [update],
  )

  const limit = Number(searchParams.get('limit') ?? String(defaultLimit)) || defaultLimit
  const setLimit = useCallback(
    (value: number) => update((next) => next.set('limit', String(value))),
    [update],
  )

  const queryParams = useMemo(() => {
    const params: Record<string, string | number> = {
      limit,
      offset: (page - 1) * limit,
      ...filters,
    }
    if (debouncedSearch) params.search = debouncedSearch
    if (sort) params.sort = sort
    return params
  }, [limit, page, filters, debouncedSearch, sort])

  return {
    searchInput,
    setSearch: setSearchInput,
    filters,
    setFilter,
    clearAdvancedFilters,
    activeFilterCount,
    sort,
    toggleSort,
    page,
    setPage,
    limit,
    setLimit,
    queryParams,
  }
}
```

- [ ] **Step 4:** `npm test -- use-list-state` → PASS. Commit `feat: useListState — URL-synced list state with debounced search`.

---

### Task 4: `StatusBadge` + `DataTable`

**Files:**

- Create: `src/components/list/StatusBadge.tsx`
- Create: `src/components/list/DataTable.tsx`
- Test: `src/components/list/DataTable.test.tsx`

**Interfaces:**

- Consumes: `@tanstack/react-table` (`ColumnDef`, `flexRender`, `getCoreRowModel`, `useReactTable`), `PaginationControl` (existing), `ListState` (Task 3).
- Produces:

```tsx
export type BadgeTone = 'green' | 'amber' | 'red' | 'slate'
export function StatusBadge(props: { tone: BadgeTone; label: string }): JSX.Element

// Column meta convention: a sortable column declares meta: { sortKey: 'issuedAt' }.
export interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[]
  data: T[]
  total: number
  list: ListState // sort/page/limit wiring
  isPending: boolean
  isError: boolean
  onRetry(): void
  emptyMessage: string
  minWidth?: string // e.g. 'min-w-[900px]'
}
export function DataTable<T>(props: DataTableProps<T>): JSX.Element
```

- [ ] **Step 1: Failing test** — `src/components/list/DataTable.test.tsx` (wrap in `MemoryRouter` because `ListState` comes from `useListState`; build it via a tiny harness component):

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { ColumnDef } from '@tanstack/react-table'
import { useListState } from '../../hooks/use-list-state'
import { DataTable } from './DataTable'

interface Row {
  id: string
  name: string
}
const COLUMNS: ColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Nome', cell: ({ row }) => row.original.name, meta: { sortKey: 'name' } },
]

function Harness(props: {
  data: Row[]
  isPending?: boolean
  isError?: boolean
  onRetry?: () => void
}) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={COLUMNS}
      data={props.data}
      total={props.data.length}
      list={list}
      isPending={props.isPending ?? false}
      isError={props.isError ?? false}
      onRetry={props.onRetry ?? (() => {})}
      emptyMessage="Nenhum registro com esses filtros."
    />
  )
}

const mount = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('DataTable', () => {
  it('renders rows and a sortable header button', () => {
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByText('Maria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /nome/i })).toBeInTheDocument()
  })

  it('shows the empty state when there are no rows', () => {
    mount(<Harness data={[]} />)
    expect(screen.getByText('Nenhum registro com esses filtros.')).toBeInTheDocument()
  })

  it('shows a retry action on error and calls it', () => {
    const onRetry = vi.fn()
    mount(<Harness data={[]} isError onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('shows skeleton rows while pending', () => {
    const { container } = mount(<Harness data={[]} isPending />)
    expect(container.querySelectorAll('[data-slot="skeleton-row"]').length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2:** `npm test -- DataTable` → FAIL.

- [ ] **Step 3: Implement.** `StatusBadge.tsx`:

```tsx
const TONES = {
  green: 'bg-green-500/10 text-green-600 border-green-500/20',
  amber: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  red: 'bg-red-500/10 text-red-600 border-red-500/20',
  slate: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
} as const

export type BadgeTone = keyof typeof TONES

export function StatusBadge({ tone, label }: { tone: BadgeTone; label: string }) {
  return (
    <span
      className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-black border ${TONES[tone]}`}
    >
      {label}
    </span>
  )
}
```

`DataTable.tsx` (visual classes copied from today's `Vouchers.tsx` table so the look does not drift):

```tsx
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import type { ListState } from '../../hooks/use-list-state'
import { PaginationControl } from '../common/PaginationControl'

export interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[]
  data: T[]
  total: number
  list: ListState
  isPending: boolean
  isError: boolean
  onRetry(): void
  emptyMessage: string
  minWidth?: string
}

export function DataTable<T>({
  columns,
  data,
  total,
  list,
  isPending,
  isError,
  onRetry,
  emptyMessage,
  minWidth = 'min-w-[900px]',
}: DataTableProps<T>) {
  const table = useReactTable({
    data,
    columns,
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
                      const sortKey = (
                        header.column.columnDef.meta as { sortKey?: string } | undefined
                      )?.sortKey
                      const label = flexRender(header.column.columnDef.header, header.getContext())
                      return (
                        <th
                          key={header.id}
                          className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted"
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
                        {columns.map((_, j) => (
                          <td key={j} className="px-6 py-5">
                            <div className="h-4 rounded-lg bg-border/60 animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : table.getRowModel().rows.map((row) => (
                      <tr key={row.id} className="hover:bg-primary/5 transition-colors">
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-6 py-4">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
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
```

(If TypeScript complains about the `meta` cast, add the module augmentation once in `src/components/list/table-meta.d.ts`: `import '@tanstack/react-table'; declare module '@tanstack/react-table' { interface ColumnMeta<TData, TValue> { sortKey?: string } }` — then drop the inline cast.)

- [ ] **Step 4:** `npm test -- DataTable` → PASS. Commit `feat: shared DataTable and StatusBadge`.

---

### Task 5: `ListToolbar` — search, quick filters, advanced panel, chips

**Files:**

- Create: `src/components/list/ListToolbar.tsx`
- Test: `src/components/list/ListToolbar.test.tsx`

**Interfaces:**

- Consumes: `ListState` (Task 3), lucide icons (`Search`, `X`, `SlidersHorizontal`).
- Produces:

```tsx
export type AdvancedField =
  | { type: 'select'; name: string; label: string; options: { value: string; label: string }[] }
  | { type: 'month'; name: string; label: string } // <input type="month">
  | { type: 'date'; name: string; label: string } // <input type="date">
  | { type: 'text'; name: string; label: string }

export interface ListToolbarProps {
  list: ListState
  searchPlaceholder: string
  /** Rendered inline to the right of the search (status tab groups etc.). */
  quickFilters?: React.ReactNode
  /** Declaring any field renders the "Filtros" button + collapsible panel + chips. */
  advancedFields?: AdvancedField[]
}
export function ListToolbar(props: ListToolbarProps): JSX.Element
```

Behavior: panel keeps a local draft (`useState<Record<string, string>>` seeded from `list.filters` on open); "Aplicar" calls `list.setFilter` per field and closes; "Limpar" calls `list.clearAdvancedFilters()` and closes. Chips render one per active non-quick filter with the field's `label` and resolved option label; clicking a chip's X calls `setFilter(name, null)`.

- [ ] **Step 1: Failing test:**

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { useListState } from '../../hooks/use-list-state'
import { ListToolbar, type AdvancedField } from './ListToolbar'

const FIELDS: AdvancedField[] = [
  {
    type: 'select',
    name: 'establishment',
    label: 'Estabelecimento',
    options: [{ value: 'e1', label: 'GAV Caldas' }],
  },
]

function Harness() {
  const list = useListState({ filters: ['establishment'] })
  return <ListToolbar list={list} searchPlaceholder="Pesquisar..." advancedFields={FIELDS} />
}

const mount = () =>
  render(
    <MemoryRouter>
      <Harness />
    </MemoryRouter>,
  )

describe('ListToolbar', () => {
  it('opens the panel, applies a filter and shows a removable chip', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    const chip = screen.getByText(/GAV Caldas/)
    expect(chip).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /remover filtro estabelecimento/i }))
    expect(screen.queryByText(/GAV Caldas/)).not.toBeInTheDocument()
  })

  it('shows the active count on the Filtros button', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByRole('button', { name: /filtros · 1/i })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2:** FAIL, then **Step 3: Implement** — `ListToolbar.tsx`:

```tsx
import { useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import type { ListState } from '../../hooks/use-list-state'

export type AdvancedField =
  | { type: 'select'; name: string; label: string; options: { value: string; label: string }[] }
  | { type: 'month'; name: string; label: string }
  | { type: 'date'; name: string; label: string }
  | { type: 'text'; name: string; label: string }

export interface ListToolbarProps {
  list: ListState
  searchPlaceholder: string
  quickFilters?: React.ReactNode
  advancedFields?: AdvancedField[]
}

const inputClass =
  'h-11 w-full rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary transition-all'

export function ListToolbar({
  list,
  searchPlaceholder,
  quickFilters,
  advancedFields = [],
}: ListToolbarProps) {
  const [panelOpen, setPanelOpen] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})

  const openPanel = () => {
    setDraft(Object.fromEntries(advancedFields.map((f) => [f.name, list.filters[f.name] ?? ''])))
    setPanelOpen(true)
  }

  const apply = () => {
    for (const field of advancedFields) list.setFilter(field.name, draft[field.name] || null)
    setPanelOpen(false)
  }

  const chipLabel = (field: AdvancedField, value: string) =>
    field.type === 'select' ? (field.options.find((o) => o.value === value)?.label ?? value) : value

  const activeChips = advancedFields.filter((f) => list.filters[f.name])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            type="text"
            value={list.searchInput}
            onChange={(e) => list.setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-10 outline-none focus:border-primary text-sm text-text-base"
          />
          {list.searchInput && (
            <button
              type="button"
              onClick={() => list.setSearch('')}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-base cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {quickFilters}

        {advancedFields.length > 0 && (
          <button
            type="button"
            onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
            className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-colors cursor-pointer ${
              list.activeFilterCount > 0
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-card/50 text-text-muted hover:text-text-base'
            }`}
          >
            <SlidersHorizontal size={16} />
            {list.activeFilterCount > 0 ? `Filtros · ${list.activeFilterCount}` : 'Filtros'}
          </button>
        )}
      </div>

      {panelOpen && (
        <div className="rounded-2xl border border-border bg-card/50 p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 animate-in fade-in slide-in-from-top-2 duration-200">
          {advancedFields.map((field) => (
            <div key={field.name}>
              <label
                htmlFor={`filter-${field.name}`}
                className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider"
              >
                {field.label}
              </label>
              {field.type === 'select' ? (
                <select
                  id={`filter-${field.name}`}
                  value={draft[field.name] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [field.name]: e.target.value }))}
                  className={inputClass}
                >
                  <option value="">Todos</option>
                  {field.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`filter-${field.name}`}
                  type={field.type}
                  value={draft[field.name] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [field.name]: e.target.value }))}
                  className={inputClass}
                />
              )}
            </div>
          ))}
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                list.clearAdvancedFilters()
                setPanelOpen(false)
              }}
              className="px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={apply}
              className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-black transition-colors cursor-pointer"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((field) => (
            <span
              key={field.name}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary"
            >
              {field.label}: {chipLabel(field, list.filters[field.name])}
              <button
                type="button"
                aria-label={`Remover filtro ${field.label}`}
                onClick={() => list.setFilter(field.name, null)}
                className="cursor-pointer hover:opacity-70"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 4:** `npm test -- ListToolbar` → PASS. Commit `feat: ListToolbar with collapsible advanced filters and chips`.

---

### Task 6: Vouchers page (pilot)

**Files:**

- Modify: `src/pages/Vouchers.tsx`

**Interfaces:**

- Consumes: everything from Tasks 1–5; existing `listVouchers`, `listEstablishments`, `queryKeys`, `BENEFICIARY_KIND_LABELS`.
- Produces: `/vouchers?q=…&status=…&establishment=…&period=…&issuedFrom=…&issuedTo=…&consumedFrom=…&consumedTo=…&beneficiaryKind=…&sort=…&page=…&limit=…`.

Keep UNTOUCHED: both modals (e-mail + Novo Voucher), all three mutations, `handleCopyCode`, `handleOpenIssueModal`, permission logic, the page header. Replace: the search/filter bar, the hand-rolled `<table>`, the local `useState` for search/status/page/limit, and the local `formatDate`/`formatDateTime`/`getStatusBadge` (import from the shared modules instead).

- [ ] **Step 1: Wire the state.** Replace the `searchTerm`/`selectedStatus`/`page`/`limit` states and the `queryParams` memo with:

```tsx
const list = useListState({
  filters: [
    'status',
    'establishment',
    'beneficiaryKind',
    'period',
    'issuedFrom',
    'issuedTo',
    'consumedFrom',
    'consumedTo',
  ],
  defaults: { status: 'AVAILABLE' },
  quickFilters: ['status'],
  defaultSort: '-issuedAt',
})

const vouchersQuery = useQuery({
  queryKey: queryKeys.vouchers.list(list.queryParams),
  queryFn: () => listVouchers(list.queryParams as ListVouchersParams),
})

const establishmentsQuery = useQuery({
  queryKey: queryKeys.establishments.list({ limit: 200 }),
  queryFn: () => listEstablishments({ limit: 200 }),
  staleTime: 5 * 60_000,
})
```

Note the `status: 'ALL'` sentinel dies: absence of the param now means "Todos", and the quick tabs call `list.setFilter('status', id === 'ALL' ? null : id)` — with `defaults: { status: 'AVAILABLE' }`, "Todos" must write an explicit marker. Simplest correct handling: drop `AVAILABLE` from `defaults` and instead pass `defaults: {}`, keeping today's initial behavior by making the AVAILABLE tab merely the visually-active one when the param is absent — decide by what `useListState` supports: with `defaults: { status: 'AVAILABLE' }`, map the "Todos" tab to `list.setFilter('status', 'ALL')` and translate `status === 'ALL'` to `undefined` before calling the API:

```tsx
const apiParams = { ...list.queryParams }
if (apiParams.status === 'ALL') delete apiParams.status
```

Use `apiParams` in both `queryKey` and `queryFn`.

- [ ] **Step 2: Columns.** Above the component:

```tsx
const VOUCHER_STATUS_BADGE: Record<string, { tone: BadgeTone; label: string }> = {
  ISSUED: { tone: 'green', label: 'Disponível' },
  AVAILABLE: { tone: 'green', label: 'Disponível' },
  VALIDATED: { tone: 'amber', label: 'Consumido' },
  CONSUMED: { tone: 'amber', label: 'Consumido' },
  EXPIRED: { tone: 'red', label: 'Expirado' },
  CANCELLED: { tone: 'red', label: 'Bloqueado' },
  BLOCKED: { tone: 'red', label: 'Bloqueado' },
}
```

Inside the component (needs the copy/mail/pdf handlers in scope), `useMemo` the defs:

```tsx
const columns = useMemo<ColumnDef<Voucher, unknown>[]>(
  () => [
    {
      id: 'voucher',
      header: 'Voucher',
      meta: { sortKey: 'code' },
      cell: ({ row }) => {
        const v = row.original
        const code = v.code || v.id.slice(0, 8)
        return (
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Ticket size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 font-mono font-black text-text-base">
                <span>{code}</span>
                <button
                  type="button"
                  onClick={() => handleCopyCode(v.id, code)}
                  className="p-1 hover:bg-input rounded-lg transition-colors text-text-muted hover:text-text-base cursor-pointer"
                  title="Copiar código"
                >
                  {copiedCodeId === v.id ? (
                    <Check size={14} className="text-green-500" />
                  ) : (
                    <Copy size={14} />
                  )}
                </button>
              </div>
              <p className="text-xs font-semibold text-text-muted">
                {v.benefit?.name ?? v.benefitName ?? 'Benefício'}
              </p>
            </div>
          </div>
        )
      },
    },
    {
      id: 'beneficiary',
      header: 'Beneficiário',
      cell: ({ row }) => {
        const v = row.original
        return (
          <div>
            <p className="text-sm font-bold text-text-base">
              {v.beneficiary?.name ?? v.beneficiaryName ?? '—'}
            </p>
            {v.beneficiaryKind && (
              <p className="text-xs font-semibold text-text-muted">
                {BENEFICIARY_KIND_LABELS[v.beneficiaryKind]}
              </p>
            )}
          </div>
        )
      },
    },
    {
      id: 'establishment',
      header: 'Estabelecimento',
      cell: ({ row }) => (
        <span className="text-sm font-bold text-text-base">
          {row.original.establishment?.name ?? row.original.establishmentName ?? 'GAV Central'}
        </span>
      ),
    },
    {
      id: 'dates',
      header: 'Emissão',
      meta: { sortKey: 'issuedAt' },
      cell: ({ row }) => {
        const v = row.original
        const consumed = v.status === 'VALIDATED' || v.status === 'CONSUMED'
        return (
          <div className="text-xs text-text-muted font-medium">
            <p>{formatDateTime(v.issuedAt)}</p>
            {consumed ? (
              <p className="text-green-600 font-bold">Utilizado: {formatDateTime(v.validatedAt)}</p>
            ) : (
              <p className="text-text-muted/80">Expira: {formatDate(v.expiresAt)}</p>
            )}
          </div>
        )
      },
    },
    {
      id: 'status',
      header: 'Status',
      meta: { sortKey: 'status' },
      cell: ({ row }) => {
        const badge = VOUCHER_STATUS_BADGE[row.original.status] ?? {
          tone: 'slate' as const,
          label: row.original.status,
        }
        return <StatusBadge tone={badge.tone} label={badge.label} />
      },
    },
    {
      id: 'actions',
      header: () => <span className="block text-right">Ações</span>,
      cell: ({ row }) => (
        /* Move today's actions <div> (PDF + Mail buttons, Vouchers.tsx lines 450-513)
         here verbatim, replacing `voucher` with `row.original` and dropping the
         e.stopPropagation() calls (rows no longer navigate). */
        <VoucherRowActions voucher={row.original} />
      ),
    },
  ],
  [copiedCodeId, canIssueVouchers, isPagana],
)
```

(Extract the current PDF/e-mail buttons into a local `VoucherRowActions` component inside the same file so the column stays readable.)

- [ ] **Step 3: Toolbar + table render.** Replace the old filter bar + table JSX with:

```tsx
<ListToolbar
  list={list}
  searchPlaceholder="Pesquisar por código, benefício, beneficiário ou parceiro..."
  quickFilters={
    <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
      {[
        { id: 'ALL', label: 'Todos' },
        { id: 'AVAILABLE', label: 'Disponíveis' },
        { id: 'CONSUMED', label: 'Consumidos' },
        { id: 'EXPIRED', label: 'Expirados' },
        { id: 'BLOCKED', label: 'Bloqueados' },
      ].map((tab) => {
        const isActive = (list.filters.status ?? 'AVAILABLE') === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => list.setFilter('status', tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  }
  advancedFields={[
    {
      type: 'select',
      name: 'establishment',
      label: 'Estabelecimento',
      options: (establishmentsQuery.data?.items ?? []).map((e) => ({ value: e.id, label: e.name })),
    },
    {
      type: 'select',
      name: 'beneficiaryKind',
      label: 'Tipo de beneficiário',
      options: [
        { value: 'COUPLE', label: 'Casal' },
        { value: 'COMPANY', label: 'PJ' },
      ],
    },
    { type: 'month', name: 'period', label: 'Período (mês)' },
    { type: 'date', name: 'issuedFrom', label: 'Emitido de' },
    { type: 'date', name: 'issuedTo', label: 'Emitido até' },
    { type: 'date', name: 'consumedFrom', label: 'Consumido de' },
    { type: 'date', name: 'consumedTo', label: 'Consumido até' },
  ]}
/>

<DataTable
  columns={columns}
  data={vouchersQuery.data?.items ?? []}
  total={vouchersQuery.data?.total ?? 0}
  list={list}
  isPending={vouchersQuery.isPending}
  isError={vouchersQuery.isError}
  onRetry={() => void vouchersQuery.refetch()}
  emptyMessage="Nenhum voucher com esses filtros."
/>
```

Backend caveat baked into the fields above: `period` combined with a status list including CONSUMED is a 400 on the API — surface API errors through the existing error state; do not pre-validate.

- [ ] **Step 4: Verify.** `npm run lint && npm test && npm run build` → green. Then run the dev app (`npm run dev`) against staging or local API and manually check: typing pauses before fetching; each tab/filter/sort updates the URL; F5 restores everything; page resets on filter change.

- [ ] **Step 5: Commit** `feat: Vouchers list on shared DataTable/ListToolbar with URL state and sorting`.

---

### Task 7: Beneficiaries page

**Files:**

- Modify: `src/pages/Beneficiaries.tsx` (read the whole file first; keep every mutation/modal/action untouched)

Recipe (same shape as Task 6 — repeat, don't reference):

```tsx
const list = useListState({
  filters: ['kind', 'classification'],
  quickFilters: ['kind'],
  defaultSort: 'name',
})
```

Columns:

```tsx
const columns = useMemo<ColumnDef<Beneficiary, unknown>[]>(() => [
  {
    id: 'beneficiary',
    header: 'Beneficiário',
    meta: { sortKey: 'name' },
    cell: ({ row }) => (
      <div>
        <p className="text-sm font-bold text-text-base">{row.original.name}</p>
        <p className="text-xs font-semibold text-text-muted">{row.original.email ?? '—'}</p>
      </div>
    ),
  },
  {
    id: 'phone',
    header: 'Telefone',
    cell: ({ row }) => <span className="text-sm font-semibold text-text-muted">{row.original.phone ?? '—'}</span>,
  },
  {
    id: 'kind',
    header: 'Tipo',
    cell: ({ row }) => (
      <StatusBadge
        tone={row.original.kind === 'COMPANY' ? 'amber' : 'green'}
        label={BENEFICIARY_KIND_LABELS[row.original.kind]}
      />
    ),
  },
  { id: 'actions', header: () => <span className="block text-right">Ações</span>,
    cell: ({ row }) => /* carry today's actions cell over verbatim, voucher → row.original */ },
], [/* deps the actions need */])
```

Toolbar: quick tabs `Todos | Casal | PJ` writing `list.setFilter('kind', null | 'COUPLE' | 'COMPANY')`; advanced field:

```tsx
{
  type: 'select', name: 'classification', label: 'Classificação (PJ)',
  options: [
    { value: 'EMPLOYEE', label: 'Funcionário' },
    { value: 'PARTNER', label: 'Parceiro' },
    { value: 'UNKNOWN', label: 'Não informado' },
  ],
}
```

- [ ] Steps: read page → wire → `npm run lint && npm test` → manual smoke → commit `feat: Beneficiaries list on shared list layer`.

---

### Task 8: Benefits page

**Files:**

- Modify: `src/pages/Benefits.tsx` (read first; keep create/edit flows untouched)

```tsx
const list = useListState({ filters: ['establishment', 'segment'], defaultSort: 'name' })
```

Columns:

```tsx
const columns = useMemo<ColumnDef<Benefit, unknown>[]>(() => [
  {
    id: 'benefit',
    header: 'Benefício',
    meta: { sortKey: 'name' },
    cell: ({ row }) => (
      <div>
        <p className="text-sm font-bold text-text-base">{row.original.name}</p>
        <p className="text-xs font-semibold text-text-muted">
          {row.original.establishment?.name ?? 'Benefício de segmento'}
        </p>
      </div>
    ),
  },
  {
    id: 'value',
    header: 'Valor',
    meta: { sortKey: 'valueTierCents' },
    cell: ({ row }) => <span className="text-sm font-bold text-text-base">{formatCentsBRL(row.original.valueTierCents)}</span>,
  },
  {
    id: 'validity',
    header: 'Validade / Elegibilidade',
    cell: ({ row }) => (
      <div className="text-xs font-medium text-text-muted">
        <p>{row.original.defaultValidityDays ? `${row.original.defaultValidityDays} dias` : '—'}</p>
        <p>{(row.original.eligibleKinds ?? ['COUPLE', 'COMPANY']).map((k) => BENEFICIARY_KIND_LABELS[k]).join(' · ')}</p>
      </div>
    ),
  },
  { id: 'actions', header: () => <span className="block text-right">Ações</span>,
    cell: ({ row }) => /* carry today's actions over verbatim */ },
], [/* deps */])
```

Advanced fields: `establishment` select (same 200-limit query as Task 6) and

```tsx
{ type: 'select', name: 'segment', label: 'Escopo', options: [
  { value: 'true', label: 'Somente segmento' },
  { value: 'false', label: 'Somente parceiro' },
] }
```

- [ ] Steps: read → wire → gate → smoke → commit `feat: Benefits list on shared list layer`.

---

### Task 9: Users page

**Files:**

- Modify: `src/pages/Users.tsx` (read first; keep create/edit/permission flows untouched — `UserCreatePage` is separate and untouched)

```tsx
const list = useListState({
  filters: ['active', 'role', 'establishment', 'pagana'],
  quickFilters: ['active'],
  defaultSort: 'name',
})
```

Columns:

```tsx
const columns = useMemo<ColumnDef<User, unknown>[]>(() => [
  {
    id: 'user',
    header: 'Usuário',
    meta: { sortKey: 'name' },
    cell: ({ row }) => (
      <div>
        <p className="text-sm font-bold text-text-base">{row.original.name ?? row.original.login}</p>
        <p className="text-xs font-semibold text-text-muted">{row.original.email ?? row.original.login}</p>
      </div>
    ),
  },
  {
    id: 'role',
    header: 'Perfil',
    cell: ({ row }) => (
      <span className="text-sm font-semibold text-text-muted">
        {typeof row.original.role === 'string' ? row.original.role : row.original.role?.name}
      </span>
    ),
  },
  {
    id: 'establishment',
    header: 'Parceiro',
    cell: ({ row }) => (
      <span className="text-sm font-bold text-text-base">
        {row.original.establishment?.name ?? (row.original.pagana ? 'Pagana' : '—')}
      </span>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <StatusBadge tone={row.original.active ? 'green' : 'red'} label={row.original.active ? 'Ativo' : 'Inativo'} />
    ),
  },
  { id: 'actions', header: () => <span className="block text-right">Ações</span>,
    cell: ({ row }) => /* carry today's actions over verbatim */ },
], [/* deps */])
```

Quick tabs `Todos | Ativos | Inativos` → `list.setFilter('active', null | 'true' | 'false')`. Advanced: `role` select from `listRoles` (queryKeys.roles.list), `establishment` select, and `{ type: 'select', name: 'pagana', label: 'Origem', options: [{ value: 'true', label: 'Somente Pagana' }, { value: 'false', label: 'Somente parceiros' }] }`.

Check the `role` field name the API expects in `listUsers` (`role` = uuid) — the select's option values must be role IDs.

- [ ] Steps: read → wire → gate → smoke → commit `feat: Users list on shared list layer`.

---

### Task 10: Partners page

**Files:**

- Modify: `src/pages/Partners.tsx` (read first; keep create/edit/navigation to PartnerDetails untouched)

```tsx
const list = useListState({
  filters: ['active', 'city', 'segment'],
  quickFilters: ['active'],
  defaultSort: 'name',
})
```

Columns:

```tsx
const columns = useMemo<ColumnDef<Establishment, unknown>[]>(() => [
  {
    id: 'partner',
    header: 'Parceiro',
    meta: { sortKey: 'name' },
    cell: ({ row }) => (
      <div>
        <p className="text-sm font-bold text-text-base">{row.original.name}</p>
        <p className="text-xs font-semibold text-text-muted font-mono">{row.original.document}</p>
      </div>
    ),
  },
  {
    id: 'city',
    header: 'Cidade',
    meta: { sortKey: 'city' },
    cell: ({ row }) => <span className="text-sm font-semibold text-text-muted">{row.original.city}</span>,
  },
  {
    id: 'segment',
    header: 'Segmento',
    cell: ({ row }) => <span className="text-sm font-bold text-text-base">{row.original.segment}</span>,
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <StatusBadge tone={row.original.active ? 'green' : 'red'} label={row.original.active ? 'Ativo' : 'Inativo'} />
    ),
  },
  { id: 'actions', header: () => <span className="block text-right">Ações</span>,
    cell: ({ row }) => /* carry today's actions over verbatim (details link etc.) */ },
], [/* deps */])
```

Quick tabs as in Task 9. Advanced: `{ type: 'text', name: 'city', label: 'Cidade' }` and `{ type: 'text', name: 'segment', label: 'Segmento' }` (plain string filters on the API).

Row click today navigates to PartnerDetails — if so, keep it by adding `onClick` on the actions cell's existing button/link only (DataTable rows are not clickable); preserve whatever navigation affordance the current page has.

- [ ] Steps: read → wire → gate → smoke → commit `feat: Partners list on shared list layer`.

---

### Task 11: Full gate, dead-code sweep, PR

- [ ] **Step 1:** Delete now-unused local helpers from the five pages (`formatDate`/`formatDateTime`/`getStatusBadge` copies) — `npm run lint` flags unused imports (eslint-plugin-unused-imports).
- [ ] **Step 2:** `npm run lint && npm run format:check && npm test && npm run build` → all green.
- [ ] **Step 3:** Manual pass over all five pages in the dev app: URL round-trip (copy URL, open new tab, same view), debounce, sorting, chips, empty/error/loading states, both Vouchers modals still working.
- [ ] **Step 4:** PR to **`develop`** (`gh pr create --base develop`) with the standard footer.

---

### Task 12: CI workflow with lint/test/build gates

Added mid-execution (2026-08-25) — ruled in because the repo has no CI gate at
all today: `.github/workflows/deploy.yml` builds and deploys on every push to
`develop`/`main` without ever running `npm run lint` or `npm test`. Baseline
`develop` has 12 test files, all in `features/*/api/*.test.ts` — this plan's
Tasks 1-3 are the first hook/unit tests in the repo; there is no CI to run
them. This task stands up that gate.

**Files:**

- Create: `.github/workflows/ci.yml`
- Modify: `eslint.config.js`
- Modify: `vite.config.ts`
- Modify: `src/features/vouchers/api/vouchers-api.ts:122-126`
- Modify: `src/pages/UserCreatePage.tsx:108-119`

**Context found while sizing this task:** `npx eslint .` today reports 13
errors, but that count is inflated 3x by a real repo defect — ESLint (like
vitest, see Task 3's finding) sweeps `.claude/worktrees/**`, linting stray
local checkouts of other branches. `npx eslint src` alone shows the true
count: **4 errors, 41 warnings**, in exactly two files:

- `src/features/vouchers/api/vouchers-api.ts:126` — `no-empty` on a bare
  `catch {}` around `await response.json()`.
- `src/pages/UserCreatePage.tsx:109,110,119` — 3 errors from the newer
  `react-hooks/set-state-in-effect` rule (2 confirmed at that rule; the third
  at 109:38 is a paired "impure function during render" diagnostic on the
  same effect) on two effects that derive form state.

`npm run lint` (`eslint .`) fails only on errors by default (warnings don't
fail the process), so fixing these 4 is what makes `npm run lint` exit 0.

**Ruling on the UserCreatePage errors:** this file is unrelated to this
plan's scope (a user create/edit form) and a textbook-correct fix for
`set-state-in-effect` (moving the derived-state computation out of the
effect into a render-time comparison against a tracked previous value, per
React's own "Adjusting some state when a prop changes" pattern) is a real
behavioral refactor of code this plan has no reason to touch. Per YAGNI and
"don't refactor beyond what the task requires," these 3 errors are deferred
with **narrow, per-line, named `eslint-disable-next-line` comments** — not a
silent swallow (the disables are grep-able and each carries a one-line
reason) — rather than a hidden refactor risk on an unrelated page. The
`vouchers-api.ts` `no-empty` IS fixed for real: it is one line, low risk,
and a genuine improvement (the empty catch currently has no explanation of
why swallowing is safe).

- [ ] **Step 1: Read the current state of both non-CI files.**

`src/features/vouchers/api/vouchers-api.ts:122-132`:

```ts
if (!response.ok) {
  let errorData: any
  try {
    errorData = await response.json()
  } catch {}
  const msg =
    errorData?.code === 'VOUCHER_NOT_RENDERABLE'
      ? 'Este voucher não pode ser gerado em PDF (somente vouchers ISSUED ou AVAILABLE).'
      : 'Não foi possível baixar o PDF do voucher.'
  throw new Error(msg)
}
```

`src/pages/UserCreatePage.tsx:108-146` (two effects; the errors are on the
first effect's condition/setState and the first `setForm` call of the
second):

```ts
useEffect(() => {
  if (roles.length > 0 && !form.roleId && !isEditing) {
    setForm((prev) => ({ ...prev, roleId: roles[0].id }))
  }
}, [roles, form.roleId, isEditing])

useEffect(() => {
  if (!userId) {
    const defaultPartnerId = !canManageMasterData
      ? (currentUser?.establishment?.id ?? currentUser?.establishmentId ?? '')
      : ''
    setForm({
      ...createEmptyUserForm(),
      partnerId: defaultPartnerId,
    })
    return
  }
  if (userQuery.data) {
    // ...unchanged, not flagged...
  }
}, [userId, userQuery.data, canManageMasterData, currentUser?.establishmentId])
```

- [ ] **Step 2: Fix `vouchers-api.ts` for real.**

```ts
if (!response.ok) {
  let errorData: any
  try {
    errorData = await response.json()
  } catch {
    // PDF error responses aren't guaranteed to be JSON (e.g. an upstream
    // proxy's HTML error page) — errorData stays undefined and the
    // generic fallback message below is used.
  }
  const msg =
    errorData?.code === 'VOUCHER_NOT_RENDERABLE'
      ? 'Este voucher não pode ser gerado em PDF (somente vouchers ISSUED ou AVAILABLE).'
      : 'Não foi possível baixar o PDF do voucher.'
  throw new Error(msg)
}
```

- [ ] **Step 3: Defer the `UserCreatePage.tsx` errors with named disables.**

Run `npx eslint src/pages/UserCreatePage.tsx` fresh (do not trust the counts
above verbatim — confirm the exact line numbers and rule id(s) still
reported, since the file may have moved since this brief was written) and
add one `eslint-disable-next-line <exact-rule-id>` comment immediately above
each flagged line, each followed by the same one-line reason:

```ts
useEffect(() => {
  if (roles.length > 0 && !form.roleId && !isEditing) {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
    setForm((prev) => ({ ...prev, roleId: roles[0].id }))
  }
}, [roles, form.roleId, isEditing])
```

If the 109:38 "impure function during render" diagnostic has a different
exact rule id than `react-hooks/set-state-in-effect`, add its own disable
comment on its own flagged line rather than guessing one name covers both.
Do not add a blanket file-level or rule-level disable — every disable must
be on the single flagged line it silences.

After Steps 2-3, `npx eslint src` must report **0 errors** (warnings are
fine — `npm run lint` only fails on errors).

- [ ] **Step 4: Stop ESLint and vitest from sweeping stray worktrees.**

Read `eslint.config.js`'s `globalIgnores([...])` call (currently
`['dist/**', 'build/**', 'coverage/**', 'node_modules/**']`) and add
`'.claude/**'` to that array — this is what makes `npx eslint .` (not just
`npx eslint src`) report the true 0-error count instead of tripling every
finding across `.claude/worktrees/*`.

Read `vite.config.ts`'s test config block and add a `test.exclude` that
starts from Vitest's own documented defaults and adds `'.claude/**'` —
do not replace the defaults, only extend them (removing the default
excludes would start sweeping `node_modules`/`dist` instead). This is the
fix Task 3's implementer flagged and the controller ruled into this task
instead of Task 4.

- [ ] **Step 5: Verify both fixes together.**

Run `npm run lint` (must exit 0) and `npm test` (the whole suite — must no
longer show the ~27 failures from `.claude/worktrees/{voucher-pj-web,writeback-web}`
that Task 3's report and review both observed; only this repo's own test
files should run).

- [ ] **Step 6: Write the CI workflow.**

Create `.github/workflows/ci.yml`. Match `.github/workflows/deploy.yml`'s
conventions exactly (read that file first): same `runs-on:
codebuild-gha-default-${{ github.run_id }}-${{ github.run_attempt }}`
runner syntax, same `actions/checkout@v4` and `actions/setup-node@v4` with
`node-version: 22` and `cache: npm`, same `npm ci` step. Trigger on
`pull_request` targeting `develop` and `main` (the repo's two integration
branches — see `voucher-web-integrates-on-develop` context: PRs land on
`develop`, occasional promotion PRs target `main`). One job, sequential
steps: `npm run lint`, then `npm test`, then `npm run build` (which runs
`tsc -b && vite build`, covering typecheck). No AWS credentials or
Terraform steps — this job never deploys, it only gates.

```yaml
# Gate de PR: lint, testes e build. Não faz deploy — ver deploy.yml para isso.
name: ci

on:
  pull_request:
    branches: [develop, main]

jobs:
  verify:
    runs-on: codebuild-gha-default-${{ github.run_id }}-${{ github.run_attempt }}

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - run: npm ci
      - run: npm run lint
      - run: npm test
      - run: npm run build
```

Adjust only if `deploy.yml`'s actual conventions differ from what's shown
above (re-read it — this brief was written from an earlier read).

- [ ] **Step 7: Commit.**

```bash
git add .github/workflows/ci.yml eslint.config.js vite.config.ts \
  src/features/vouchers/api/vouchers-api.ts src/pages/UserCreatePage.tsx
git commit -m "ci: add PR gate (lint, test, build) and stop tooling from sweeping .claude/worktrees"
```

**Note for the controller/PR description:** this workflow only becomes a
real _gate_ once someone with repo admin access marks it as a required
status check in `develop`'s and `main`'s branch protection settings — that
is a GitHub repo-settings change, not a code change, and is outside this
task's reach. Say so explicitly in the final PR description.
