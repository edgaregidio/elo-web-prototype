import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { useSearchableOptions } from './use-searchable-options'
import type { PageResult } from '../types/pagination.types'

interface Item {
  id: string
  name: string
}

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function page(items: Item[], total = items.length): PageResult<Item> {
  return { items, total, limit: 20, offset: 0 }
}

describe('useSearchableOptions', () => {
  it('busca a lista pelo texto digitado (debounced) quando nada está selecionado', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([{ id: 'e1', name: 'GAV Caldas' }]))
    const fetchById = vi.fn()
    const onChange = vi.fn()

    const { result } = renderHook(
      () =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: null,
          onChange,
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: true,
          debounceMs: 10,
        }),
      { wrapper },
    )

    result.current.setSearch('caldas')

    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith('caldas'))
    await waitFor(() => expect(result.current.results).toEqual([{ id: 'e1', name: 'GAV Caldas' }]))
    expect(result.current.selectedItem).toBeNull()
  })

  // O contrato MUDOU com o Combobox: abrir um picker que já tem valor, para
  // trocá-lo, é o caso normal — então a lista vem, e quem decide é `enabled`.
  it('resolve o item selecionado via fetchById e ainda assim lista, porque trocar é o caso normal', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn().mockResolvedValue({ id: 'e1', name: 'GAV Caldas' })
    const onChange = vi.fn()

    const { result } = renderHook(
      () =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: 'e1',
          onChange,
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: true,
        }),
      { wrapper },
    )

    await waitFor(() =>
      expect(result.current.selectedItem).toEqual({ id: 'e1', name: 'GAV Caldas' }),
    )
    expect(fetchById).toHaveBeenCalledWith('e1')
    expect(fetchOptions).toHaveBeenCalled()
  })

  it('não consulta a lista enquanto enabled é falso', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn()

    renderHook(
      () =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: null,
          onChange: vi.fn(),
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: false,
        }),
      { wrapper },
    )

    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(fetchOptions).not.toHaveBeenCalled()
  })

  it('select() define o item escolhido sem precisar buscar por id de novo', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([{ id: 'e1', name: 'GAV Caldas' }]))
    const fetchById = vi.fn()
    const onChange = vi.fn()

    const { result, rerender } = renderHook(
      (props: { value: string | null }) =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: props.value,
          onChange,
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: true,
          debounceMs: 10,
        }),
      { wrapper, initialProps: { value: null as string | null } },
    )

    await waitFor(() => expect(result.current.results.length).toBe(1))

    result.current.select({ id: 'e1', name: 'GAV Caldas' })
    expect(onChange).toHaveBeenCalledWith('e1')

    rerender({ value: 'e1' })

    await waitFor(() =>
      expect(result.current.selectedItem).toEqual({ id: 'e1', name: 'GAV Caldas' }),
    )
    expect(fetchById).not.toHaveBeenCalled()
  })

  it('clear() limpa a seleção e o texto de busca', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn().mockResolvedValue({ id: 'e1', name: 'GAV Caldas' })
    const onChange = vi.fn()

    const { result } = renderHook(
      () =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: 'e1',
          onChange,
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: true,
        }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.selectedItem).not.toBeNull())

    result.current.setSearch('resquicio')
    result.current.clear()

    expect(onChange).toHaveBeenCalledWith(null)
    expect(result.current.search).toBe('')
  })

  it('expõe erro ao resolver o item selecionado sem perder o value original', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn().mockRejectedValue(new Error('not found'))
    const onChange = vi.fn()

    const { result } = renderHook(
      () =>
        useSearchableOptions<Item>({
          namespace: 'establishments',
          value: 'stale-id',
          onChange,
          fetchOptions,
          fetchById,
          getId: (i) => i.id,
          enabled: true,
        }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSelectedError).toBe(true))
    expect(result.current.selectedItem).toBeNull()
  })
})
