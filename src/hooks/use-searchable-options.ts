import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { PageResult } from '../types/pagination.types'
import { useDebouncedValue } from './use-debounced-value'

export interface UseSearchableOptionsConfig<T> {
  /** Identifica as query keys deste picker (ex.: 'establishments'). */
  namespace: string
  value: string | null
  onChange: (value: string | null) => void
  fetchOptions: (search: string) => Promise<PageResult<T>>
  fetchById: (id: string) => Promise<T>
  getId: (item: T) => string
  debounceMs?: number
  enabled?: boolean
}

export interface UseSearchableOptionsResult<T> {
  search: string
  setSearch: (value: string) => void
  results: T[]
  total: number
  isLoadingResults: boolean
  selectedItem: T | null
  isResolvingSelected: boolean
  isSelectedError: boolean
  select: (item: T) => void
  clear: () => void
}

export function useSearchableOptions<T>({
  namespace,
  value,
  onChange,
  fetchOptions,
  fetchById,
  getId,
  debounceMs = 350,
  enabled = true,
}: UseSearchableOptionsConfig<T>): UseSearchableOptionsResult<T> {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), debounceMs)

  const selectedQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'byId', value],
    queryFn: () => fetchById(value as string),
    enabled: enabled && Boolean(value),
    staleTime: Infinity,
    retry: false,
  })

  const listQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'list', debouncedSearch],
    queryFn: () => fetchOptions(debouncedSearch),
    enabled: enabled && !value,
  })

  function select(item: T) {
    queryClient.setQueryData(['searchable-options', namespace, 'byId', getId(item)], item)
    setSearch('')
    onChange(getId(item))
  }

  function clear() {
    setSearch('')
    onChange(null)
  }

  return {
    search,
    setSearch,
    results: listQuery.data?.items ?? [],
    total: listQuery.data?.total ?? 0,
    isLoadingResults: listQuery.isLoading,
    selectedItem: selectedQuery.data ?? null,
    isResolvingSelected: selectedQuery.isLoading,
    isSelectedError: selectedQuery.isError,
    select,
    clear,
  }
}
