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
