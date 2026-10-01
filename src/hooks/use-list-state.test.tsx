import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useListState } from './use-list-state'

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={['/vouchers']}>{children}</MemoryRouter>
)

const wrapperWithEntry = (initialEntry: string) => {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
  )
  return Wrapper
}

const CONFIG = {
  filters: ['status', 'establishment'] as const,
  defaults: { status: 'AVAILABLE' },
  quickFilters: ['status'] as const,
  defaultSort: '-issuedAt',
  defaultLimit: 10,
}

describe('useListState', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    window.sessionStorage.clear()
    vi.useRealTimers()
  })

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

  it('preserves a deep-linked page when the debounced search already matches the URL on mount', () => {
    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?q=abc&page=3'),
    })
    // Mount-time echo already equals the URL's `q`; let the debounce timer
    // run to prove the sync effect does NOT treat this as a real change.
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.page).toBe(3)
    expect(result.current.searchInput).toBe('abc')
    expect(result.current.queryParams.search).toBe('abc')
  })

  it('still resets the page when the search value genuinely changes after mount', () => {
    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?q=abc&page=3'),
    })
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.page).toBe(3)

    act(() => result.current.setSearch('xyz'))
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.queryParams.search).toBe('xyz')
    expect(result.current.page).toBe(1)
  })

  it('keeps setFilter/clearAdvancedFilters referentially stable across renders with inline config literals', () => {
    const { result, rerender } = renderHook(
      () =>
        useListState({
          filters: ['status', 'establishment'],
          defaults: { status: 'AVAILABLE' },
          quickFilters: ['status'],
          defaultSort: '-issuedAt',
          defaultLimit: 10,
        }),
      { wrapper },
    )
    const firstSetFilter = result.current.setFilter
    const firstClearAdvancedFilters = result.current.clearAdvancedFilters

    rerender()

    expect(result.current.setFilter).toBe(firstSetFilter)
    expect(result.current.clearAdvancedFilters).toBe(firstClearAdvancedFilters)
  })

  it('saves the managed query string in sessionStorage when filters change', async () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })

    act(() => result.current.setFilter('establishment', 'abc-123'))

    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('establishment=abc-123')
  })

  it('restores sessionStorage state when the list URL arrives clean', async () => {
    window.sessionStorage.setItem(
      'list-state:/vouchers',
      'q=maria&status=CONSUMED&establishment=abc-123&page=3&limit=20&sort=code',
    )

    const { result } = renderHook(() => useListState(CONFIG), { wrapper })

    expect(result.current.searchInput).toBe('maria')
    expect(result.current.filters).toMatchObject({
      status: 'CONSUMED',
      establishment: 'abc-123',
    })
    expect(result.current.page).toBe(3)
    expect(result.current.limit).toBe(20)
    expect(result.current.sort).toBe('code')
    expect(result.current.queryParams).toMatchObject({
      search: 'maria',
      status: 'CONSUMED',
      establishment: 'abc-123',
      limit: 20,
      offset: 40,
      sort: 'code',
    })
  })

  it('keeps explicit URL params ahead of stale sessionStorage state', async () => {
    window.sessionStorage.setItem(
      'list-state:/vouchers',
      'q=old&status=CONSUMED&establishment=old-establishment&page=4',
    )

    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?q=new&establishment=new-establishment&page=2'),
    })

    act(() => vi.advanceTimersByTime(350))

    expect(result.current.searchInput).toBe('new')
    expect(result.current.filters).toMatchObject({
      status: 'AVAILABLE',
      establishment: 'new-establishment',
    })
    expect(result.current.page).toBe(2)
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe(
      'q=new&establishment=new-establishment&page=2',
    )
  })
})
