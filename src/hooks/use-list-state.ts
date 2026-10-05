import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import {
  LIST_STATE_PREFIX,
  readStoredListState,
  writeStoredListState,
  removeStoredListState,
} from '../lib/list-state-storage'
import { useDebouncedValue } from './use-debounced-value'

export interface UseListStateConfig {
  /** Advanced/quick filter param names this page serializes to the URL. */
  filters: readonly string[]
  /** Disable session persistence for lists embedded in detail pages. */
  persist?: boolean
  /** Params whose ABSENCE means this default (e.g. { status: 'AVAILABLE' }). */
  defaults?: Record<string, string>
  /** Filter names excluded from chips/activeFilterCount (quick filters). */
  quickFilters?: readonly string[]
  /** Filter names that should be ignored entirely (e.g., hidden by permissions). */
  hiddenFilters?: readonly string[]
  defaultSort?: string
  defaultLimit?: number // 10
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
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const storageKey = config.persist === false ? null : `${LIST_STATE_PREFIX}${location.pathname}`
  const managedFilterKey = filterNames.join('\0')
  const managedParamNames = useMemo(
    () => ['q', 'sort', 'page', 'limit', ...filterNames],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [managedFilterKey],
  )
  // Capture storage once per route entry. After any navigation commit the
  // URL wins, including an empty URL produced by clearing the last filter.
  const createEntry = () => {
    const saved =
      storageKey && !hasManagedParams(searchParams, managedParamNames)
        ? readStoredListState(storageKey)
        : null
    const restored = pickManagedParams(new URLSearchParams(saved ?? ''), managedParamNames)
    const params = new URLSearchParams(searchParams)
    restored.forEach((value, name) => params.append(name, value))
    return { storageKey, locationKey: location.key, params, restore: restored.size > 0 }
  }
  const [entry, setEntry] = useState(createEntry)
  const activeEntry = entry.storageKey === storageKey ? entry : createEntry()
  if (entry !== activeEntry) {
    setEntry(activeEntry)
  }
  const isRestoring = activeEntry.restore && activeEntry.locationKey === location.key
  const effectiveSearchParams = isRestoring ? activeEntry.params : searchParams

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
  const [search, setSearchInput] = useState(() => ({
    storageKey,
    value: effectiveSearchParams.get('q') ?? '',
  }))
  if (search.storageKey !== storageKey) {
    setSearchInput({ storageKey, value: effectiveSearchParams.get('q') ?? '' })
  }
  const searchInput = search.value
  const debounced = useDebouncedValue(search)
  const debouncedSearch =
    debounced.storageKey === storageKey
      ? debounced.value.trim()
      : (effectiveSearchParams.get('q') ?? '')
  const setSearch = useCallback(
    (value: string) => setSearchInput({ storageKey, value }),
    [storageKey],
  )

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
    searchParamsRef.current = effectiveSearchParams
  }, [effectiveSearchParams])

  useEffect(() => {
    if (isRestoring) setSearchParams(activeEntry.params, { replace: true })
  }, [activeEntry.params, isRestoring, setSearchParams])

  useEffect(() => {
    if (!storageKey || isRestoring) return
    const managed = pickManagedParams(searchParams, managedParamNames)
    if (managed.size) writeStoredListState(storageKey, managed.toString())
    else removeStoredListState(storageKey)
  }, [isRestoring, managedParamNames, searchParams, storageKey])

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

  useEffect(() => {
    // Only write (and drop `page`) when the search actually changed — on
    // mount, `debouncedSearch` already equals the URL's `q`, and writing
    // unconditionally here would silently reset a deep-linked `page`.
    const currentQ = effectiveSearchParams.get('q') ?? ''
    if (currentQ === debouncedSearch) return
    update((next) => {
      if (debouncedSearch) next.set('q', debouncedSearch)
      else next.delete('q')
    })
  }, [debouncedSearch, effectiveSearchParams, update])

  const filters = useMemo(() => {
    const resolved: Record<string, string> = {}
    for (const name of filterNames) {
      const value = effectiveSearchParams.get(name) ?? defaults[name]
      if (value) resolved[name] = value
    }
    return resolved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSearchParams])

  const setFilter = useCallback(
    (name: string, value: string | null) => {
      const currentDefaults = configRef.current.defaults ?? {}
      update((next) => {
        if (!value || value === currentDefaults[name]) next.delete(name)
        else next.set(name, value)
      })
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
      effectiveSearchParams.get(name) &&
      effectiveSearchParams.get(name) !== defaults[name],
  ).length

  const sort = effectiveSearchParams.get('sort') ?? config.defaultSort
  const toggleSort = useCallback(
    (key: string) => {
      update((next) => {
        const current = next.get('sort') ?? config.defaultSort
        next.set('sort', current === key ? `-${key}` : key)
      })
    },
    [update, config.defaultSort],
  )

  const page = Math.max(1, Number(effectiveSearchParams.get('page') ?? '1') || 1)
  const setPage = useCallback(
    (value: number) => update((next) => next.set('page', String(value)), true),
    [update],
  )

  const limit = Number(effectiveSearchParams.get('limit') ?? String(defaultLimit)) || defaultLimit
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
    setSearch,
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

function hasManagedParams(
  searchParams: URLSearchParams,
  managedParamNames: readonly string[],
): boolean {
  return managedParamNames.some((name) => searchParams.has(name))
}

function pickManagedParams(params: URLSearchParams, names: readonly string[]): URLSearchParams {
  const managed = new URLSearchParams()
  params.forEach((value, name) => {
    if (names.includes(name)) managed.append(name, value)
  })
  return managed
}
