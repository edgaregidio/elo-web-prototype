import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useDebouncedValue } from './use-debounced-value'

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
  searchInput: string
  setSearch(value: string): void
  filters: Record<string, string>
  /**
   * Writes a filter and goes back to page 1, unless `keepPage` (a silent
   * cleanup that does not change what the query returns).
   */
  setFilter(name: string, value: string | null, options?: { keepPage?: boolean }): void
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

  /**
   * Latest config, read inside callbacks instead of closing over
   * `filterNames`/`defaults`/`quickFilters` directly. Callers commonly pass
   * inline array/object literals, which would otherwise change identity
   * every render and defeat memoization of `setFilter`/`clearAdvancedFilters`.
   */
  const configRef = useRef(config)
  useEffect(() => {
    configRef.current = config
  })

  // Local echo of `q` so typing is immediate; the URL follows debounced.
  const urlQ = searchParams.get('q') ?? ''
  const [searchInput, setSearchInput] = useState(urlQ)
  const debouncedSearch = useDebouncedValue(searchInput.trim())

  /**
   * Follow `q` changes that come from outside this hook (C1, PP-98): the
   * global search navigates to the SAME route with a new `?q=` (e.g. from
   * /vouchers to /vouchers?q=8583G2), the page does not remount, and the
   * local echo would otherwise keep the old text and write it back over the
   * URL. Our own writes always set `q` to `debouncedSearch`, so a new URL `q`
   * that differs from it came from elsewhere and replaces the local text.
   * Adjusted during render (the "previous value in state" pattern) rather
   * than in an effect, so there is no frame showing the stale text.
   */
  const [lastSeenUrlQ, setLastSeenUrlQ] = useState(urlQ)
  if (urlQ !== lastSeenUrlQ) {
    setLastSeenUrlQ(urlQ)
    if (urlQ !== debouncedSearch) setSearchInput(urlQ)
  }

  /**
   * Tracks the params our own writes intend to produce. React Router's
   * `setSearchParams` closes over the render-time `searchParams` snapshot
   * (not a live ref) and calls `navigate()` directly rather than queuing a
   * composable state update, so two synchronous calls in the same handler
   * (e.g. applying several filters at once) would each read the SAME stale
   * snapshot and the second call would silently discard the first. Basing
   * every write on this ref instead of on react-router's functional-updater
   * argument keeps synchronous multi-field writes cumulative.
   */
  const searchParamsRef = useRef(searchParams)
  useEffect(() => {
    searchParamsRef.current = searchParams
  })

  /** Every write goes through here: mutate a copy, drop `page` unless kept. */
  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, keepPage = false) => {
      const next = new URLSearchParams(searchParamsRef.current)
      mutate(next)
      if (!keepPage) next.delete('page')
      searchParamsRef.current = next
      setSearchParams(next, { replace: true })
    },
    [setSearchParams],
  )

  /**
   * The debounced text the effect below last acted on. `update` changes
   * identity whenever react-router's `setSearchParams` does (on every
   * location change), so the effect also re-runs on navigation; this ref
   * makes it act only when the DEBOUNCED TEXT itself changed. An outside
   * navigation that brings a new `q` must not be answered by writing the
   * (still-debouncing) old text back (C1).
   */
  const handledSearchRef = useRef<string | null>(null)
  useEffect(() => {
    if (handledSearchRef.current === debouncedSearch) return
    handledSearchRef.current = debouncedSearch
    // Only write (and drop `page`) when the search actually differs from the
    // URL — on mount `debouncedSearch` already equals the URL's `q`, and
    // writing unconditionally would silently reset a deep-linked `page`.
    const currentQ = searchParamsRef.current.get('q') ?? ''
    if (currentQ === debouncedSearch) return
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
    (name: string, value: string | null, options?: { keepPage?: boolean }) => {
      const currentDefaults = configRef.current.defaults ?? {}
      update((next) => {
        if (!value || value === currentDefaults[name]) next.delete(name)
        else next.set(name, value)
      }, options?.keepPage)
    },
    [update],
  )

  const clearAdvancedFilters = useCallback(() => {
    const currentFilterNames = configRef.current.filters
    const currentQuickFilters = configRef.current.quickFilters ?? []
    update((next) => {
      for (const name of currentFilterNames) {
        if (!currentQuickFilters.includes(name)) next.delete(name)
      }
    })
  }, [update])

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
    // The URL's `q` (not the debounced echo) drives the query, so an outside
    // navigation to `?q=X` queries X at once instead of after the debounce.
    // Typing still reaches it debounced, because the URL follows debounced.
    const search = urlQ.trim()
    if (search) params.search = search
    if (sort) params.sort = sort
    return params
  }, [limit, page, filters, urlQ, sort])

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
