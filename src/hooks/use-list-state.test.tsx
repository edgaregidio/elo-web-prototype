import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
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

  it('setFilter resets the page unless keepPage is asked for', () => {
    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?establishment=abc&page=3'),
    })
    act(() => result.current.setFilter('establishment', null, { keepPage: true }))
    expect(result.current.filters.establishment).toBeUndefined()
    expect(result.current.page).toBe(3)

    act(() => result.current.setFilter('establishment', 'xyz'))
    expect(result.current.page).toBe(1)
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

  // C1 (PP-98 PR3): a busca global navega para a MESMA rota com um `q` novo
  // (ex.: /vouchers → /vouchers?q=BBB). A página não remonta, então o hook
  // precisa acompanhar o `q` que veio de fora em vez de reescrever o antigo.
  it('follows an external navigation to the same route with a new q', () => {
    const { result } = renderHook(
      () => ({ list: useListState(CONFIG), navigate: useNavigate(), location: useLocation() }),
      { wrapper: wrapperWithEntry('/vouchers?q=AAA&page=2') },
    )
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.list.queryParams.search).toBe('AAA')

    act(() => result.current.navigate('/vouchers?q=BBB'))
    expect(result.current.list.searchInput).toBe('BBB')
    expect(result.current.list.queryParams.search).toBe('BBB')

    act(() => vi.advanceTimersByTime(350))
    expect(new URLSearchParams(result.current.location.search).get('q')).toBe('BBB')
    expect(result.current.list.searchInput).toBe('BBB')
    expect(result.current.list.queryParams.search).toBe('BBB')
  })

  it('an external navigation that drops q clears the search input', () => {
    const { result } = renderHook(
      () => ({ list: useListState(CONFIG), navigate: useNavigate(), location: useLocation() }),
      { wrapper: wrapperWithEntry('/vouchers?q=AAA') },
    )
    act(() => vi.advanceTimersByTime(350))

    act(() => result.current.navigate('/vouchers'))
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.list.searchInput).toBe('')
    expect(result.current.list.queryParams.search).toBeUndefined()
    expect(result.current.location.search).toBe('')
  })

  it('an external navigation that changes only other params keeps the typed search', () => {
    const { result } = renderHook(
      () => ({ list: useListState(CONFIG), navigate: useNavigate(), location: useLocation() }),
      { wrapper },
    )
    act(() => result.current.list.setSearch('maria'))
    act(() => vi.advanceTimersByTime(350))
    act(() => result.current.navigate('/vouchers?q=maria&status=ALL'))
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.list.searchInput).toBe('maria')
    expect(result.current.list.filters.status).toBe('ALL')
    expect(new URLSearchParams(result.current.location.search).get('q')).toBe('maria')
  })
})
