import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient } from '../test/renderWithProviders'
import { useListPreferences } from './use-list-preferences'
import * as api from '../lib/list-preferences/list-preferences-api'

vi.mock('../lib/list-preferences/list-preferences-api')

function wrapper({ children }: { children: React.ReactNode }) {
  const client = createTestQueryClient()
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe('useListPreferences (PP-468)', () => {
  beforeEach(() => {
    vi.mocked(api.fetchListPreferencesApi).mockResolvedValue({
      vouchers: { columnOrder: ['name'], hiddenColumns: [] },
    })
    vi.mocked(api.putListPreferenceApi).mockResolvedValue({ columnOrder: ['name'], hiddenColumns: [] })
    vi.mocked(api.deleteListPreferenceApi).mockResolvedValue(undefined)
  })

  it('expõe a preferência salva para o listId pedido', async () => {
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.columnOrder).toEqual(['name'])
  })

  it('setPreference atualiza local na hora, sem esperar o debounce', async () => {
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.setPreference({ columnOrder: ['status', 'name'], hiddenColumns: [] }))
    expect(result.current.columnOrder).toEqual(['status', 'name'])
  })

  it('persiste só depois do debounce assentar, uma vez', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.setPreference({ columnOrder: ['a'], hiddenColumns: [] }))
    act(() => result.current.setPreference({ columnOrder: ['a', 'b'], hiddenColumns: [] }))
    expect(api.putListPreferenceApi).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(api.putListPreferenceApi).toHaveBeenCalledTimes(1)
    expect(api.putListPreferenceApi).toHaveBeenCalledWith('vouchers', {
      columnOrder: ['a', 'b'],
      hiddenColumns: [],
    })
    vi.useRealTimers()
  })

  it('resetToDefault limpa local e chama delete', async () => {
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.resetToDefault())
    expect(result.current.columnOrder).toBeUndefined()
    await waitFor(() => expect(api.deleteListPreferenceApi).toHaveBeenCalledWith('vouchers'))
  })

  it('PUT falhando mantém o estado otimista local', async () => {
    vi.mocked(api.putListPreferenceApi).mockRejectedValueOnce(new Error('network'))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.setPreference({ columnOrder: ['z'], hiddenColumns: [] }))
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(result.current.columnOrder).toEqual(['z'])
    vi.useRealTimers()
  })
})
