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
  /**
   * Resolve o item de um `value` já escolhido. Opcional: um picker que só
   * ACRESCENTA (valor sempre nulo) não tem o que resolver.
   */
  fetchById?: (id: string) => Promise<T>
  getId: (item: T) => string
  debounceMs?: number
  /**
   * Liga a consulta de LISTA, e é amarrado ao menu aberto. Sem isso, todo
   * picker da página consulta na montagem mesmo fechado — o modal de emissão
   * de voucher fazia duas requisições só de existir.
   *
   * A consulta que resolve o VALOR não passa por aqui: o rótulo do item já
   * escolhido precisa aparecer com o menu fechado.
   */
  enabled: boolean
}

export interface UseSearchableOptionsResult<T> {
  search: string
  setSearch: (value: string) => void
  results: T[]
  total: number
  isLoadingResults: boolean
  /** Requisição em curso (ou termo ainda no debounce): o vazio não é resposta. */
  isSearching: boolean
  /** A busca falhou (rede, API): o vazio NÃO é "nenhum resultado". */
  isResultsError: boolean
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
  enabled,
}: UseSearchableOptionsConfig<T>): UseSearchableOptionsResult<T> {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), debounceMs)

  const selectedQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'byId', value],
    queryFn: () => fetchById!(value as string),
    // Não passa por `enabled`: o rótulo do item escolhido tem de aparecer com
    // o menu fechado.
    enabled: Boolean(value) && fetchById !== undefined,
    staleTime: Infinity,
    retry: false,
  })

  const listQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'list', debouncedSearch],
    queryFn: () => fetchOptions(debouncedSearch),
    // `enabled` e NÃO `enabled && !value`: num combobox de verdade, abrir com
    // um valor já escolhido para trocá-lo é o caso normal, e a lista precisa vir.
    enabled,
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
    isSearching: listQuery.isFetching || search.trim() !== debouncedSearch,
    isResultsError: listQuery.isError,
    selectedItem: selectedQuery.data ?? null,
    isResolvingSelected: selectedQuery.isLoading,
    isSelectedError: selectedQuery.isError,
    select,
    clear,
  }
}
