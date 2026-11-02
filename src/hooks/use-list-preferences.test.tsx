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
    vi.clearAllMocks()
    vi.mocked(api.fetchListPreferencesApi).mockResolvedValue({
      vouchers: { columnOrder: ['name'], hiddenColumns: [] },
    })
    vi.mocked(api.putListPreferenceApi).mockResolvedValue({
      columnOrder: ['name'],
      hiddenColumns: [],
    })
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

  it('edição feita com um PUT em voo sobrevive ao sucesso desse PUT e é enviada depois', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const prefA = { columnOrder: ['a'], hiddenColumns: [] }
    const prefB = { columnOrder: ['a', 'b'], hiddenColumns: ['b'] }
    let resolveFirstPut: (value: typeof prefA) => void = () => {}
    // O servidor devolve o que recebeu; o PUT #1 fica pendurado até o teste soltar.
    vi.mocked(api.putListPreferenceApi).mockImplementation((_id, pref) => Promise.resolve(pref))
    vi.mocked(api.putListPreferenceApi).mockImplementationOnce(
      () => new Promise((resolve) => (resolveFirstPut = resolve)),
    )
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => result.current.setPreference(prefA))
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(api.putListPreferenceApi).toHaveBeenCalledTimes(1)
    expect(api.putListPreferenceApi).toHaveBeenLastCalledWith('vouchers', prefA)

    // Segunda edição ANTES do PUT #1 responder.
    act(() => result.current.setPreference(prefB))
    await act(async () => {
      resolveFirstPut(prefA)
      // O notifyManager do react-query agenda em setTimeout(0): avança só o
      // bastante para o onSuccess gravar no cache, bem antes dos 500ms.
      await vi.advanceTimersByTimeAsync(20)
    })
    // O sucesso do PUT #1 grava A no cache — não pode reverter a tela para A.
    expect(result.current.columnOrder).toEqual(['a', 'b'])
    expect(result.current.hiddenColumns).toEqual(['b'])

    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(api.putListPreferenceApi).toHaveBeenCalledTimes(2)
    expect(api.putListPreferenceApi).toHaveBeenLastCalledWith('vouchers', prefB)
    expect(result.current.columnOrder).toEqual(['a', 'b'])
    vi.useRealTimers()
  })

  it('edição feita com o DELETE do reset em voo sobrevive ao sucesso dele', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let resolveDelete: () => void = () => {}
    vi.mocked(api.deleteListPreferenceApi).mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveDelete = resolve)),
    )
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => result.current.resetToDefault())
    await waitFor(() => expect(api.deleteListPreferenceApi).toHaveBeenCalledWith('vouchers'))
    act(() => result.current.setPreference({ columnOrder: ['x'], hiddenColumns: [] }))
    await act(async () => {
      resolveDelete()
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(result.current.columnOrder).toEqual(['x'])
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(api.putListPreferenceApi).toHaveBeenLastCalledWith('vouchers', {
      columnOrder: ['x'],
      hiddenColumns: [],
    })
    vi.useRealTimers()
  })

  it('valor novo vindo de fora (refetch) ainda substitui o override local', async () => {
    const client = createTestQueryClient()
    const ownWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper: ownWrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.setPreference({ columnOrder: ['local'], hiddenColumns: [] }))
    vi.mocked(api.fetchListPreferencesApi).mockResolvedValueOnce({
      vouchers: { columnOrder: ['outra-aba'], hiddenColumns: [] },
    })
    await act(async () => {
      await client.refetchQueries()
    })
    await waitFor(() => expect(result.current.columnOrder).toEqual(['outra-aba']))
  })

  it('viewMode é undefined quando não há preferência salva (nunca escolhido)', async () => {
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.viewMode).toBeUndefined()
  })

  it('viewMode reflete o valor salvo quando presente', async () => {
    vi.mocked(api.fetchListPreferencesApi).mockResolvedValue({
      vouchers: { columnOrder: ['name'], hiddenColumns: [], viewMode: 'cards' },
    })
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.viewMode).toBe('cards')
  })

  it('setPreference com viewMode novo persiste depois do debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = renderHook(() => useListPreferences('vouchers'), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() =>
      result.current.setPreference({ columnOrder: ['name'], hiddenColumns: [], viewMode: 'cards' }),
    )
    expect(result.current.viewMode).toBe('cards')
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    expect(api.putListPreferenceApi).toHaveBeenCalledWith('vouchers', {
      columnOrder: ['name'],
      hiddenColumns: [],
      viewMode: 'cards',
    })
    vi.useRealTimers()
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
