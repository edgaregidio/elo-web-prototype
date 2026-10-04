import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listSyncConfigOptions } from '../api/sync-config-api'
import {
  NAME_LOOKUP_CHUNK,
  NAME_RETRY_LIMIT,
  rememberOptionName,
  retryUnknownNames,
  useOptionNames,
} from './use-option-names'
import { queryKeys } from '../../../lib/query/query-keys'

vi.mock('../api/sync-config-api', () => ({ listSyncConfigOptions: vi.fn() }))

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, wrapper }
}

describe('useOptionNames', () => {
  beforeEach(() => {
    vi.mocked(listSyncConfigOptions).mockReset()
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      const items = (params.ids ?? []).map((id) => ({ id, name: `Nome ${id}` }))
      return {
        items,
        total: items.length,
        limit: params.limit ?? 0,
        offset: 0,
        complete: true,
      }
    })
  })

  it('consulta em lotes, nunca com limit acima do teto', async () => {
    const ids = Array.from({ length: NAME_LOOKUP_CHUNK * 2 + 5 }, (_, i) => String(i + 1))
    const { wrapper } = setup()

    const { result } = renderHook(() => useOptionNames('units', ids), { wrapper })

    await waitFor(() => expect(result.current.size).toBe(ids.length))
    const limits = vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.limit)
    expect(limits).toEqual([NAME_LOOKUP_CHUNK, NAME_LOOKUP_CHUNK, 5])
  })

  it('um pedaço que falha não descarta os nomes dos outros', async () => {
    const ids = Array.from({ length: NAME_LOOKUP_CHUNK + 1 }, (_, i) => String(i + 1))
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      if ((params.ids ?? []).length === 1) throw new Error('falhou')
      const items = (params.ids ?? []).map((id) => ({ id, name: `Nome ${id}` }))
      return {
        items,
        total: items.length,
        limit: params.limit ?? 0,
        offset: 0,
        complete: true,
      }
    })
    const { wrapper } = setup()

    const { result } = renderHook(() => useOptionNames('units', ids), { wrapper })

    await waitFor(() => expect(result.current.size).toBe(NAME_LOOKUP_CHUNK))
    // O pedaço que falhou (um id só) fica sem nome; os outros chegaram.
    expect(ids.filter((id) => !result.current.has(id))).toHaveLength(1)
  })

  it('resposta incompleta (itens descartados ou cortada) não marca o que falta como desconhecido', async () => {
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [{ id: '7', name: 'Nome 7' }],
      total: 1,
      limit: 1, // teto do servidor menor que o pedaço pedido
      offset: 0,
      complete: false,
    })
    const { queryClient, wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    const map = queryClient.getQueryData<Record<string, string | null>>(
      queryKeys.syncConfig.nameMap('tenants'),
    )
    expect(map).not.toHaveProperty('9')
  })

  it('esgotadas as tentativas, para de perguntar SEM afirmar que o id é desconhecido', async () => {
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [{ id: '7', name: 'Nome 7' }],
      total: 1,
      limit: 1,
      offset: 0,
      complete: false,
    })
    const { queryClient, wrapper } = setup()
    // O '9' já teve todas as tentativas menos uma, há muito tempo (está na vez).
    queryClient.setQueryData(queryKeys.syncConfig.nameAttempts('tenants'), {
      '9': { count: NAME_RETRY_LIMIT - 1, at: 0 },
    })
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    // Sem nome ("ID 9"), não `null`: uma queda não prova que o backend não conhece.
    expect(result.current.has('9')).toBe(false)
    expect(
      queryClient.getQueryData<Record<string, { count: number }>>(
        queryKeys.syncConfig.nameAttempts('tenants'),
      )?.['9']?.count,
    ).toBe(NAME_RETRY_LIMIT)
    // Observada enquanto a tela está aberta: o cache não a descarta no meio.
    const attempts = queryClient
      .getQueryCache()
      .find({ queryKey: queryKeys.syncConfig.nameAttempts('tenants'), exact: true })
    expect(attempts?.getObserversCount()).toBeGreaterThan(0)

    // Esgotado: uma nova rodada (foco, intervalo) não o pede mais...
    vi.mocked(listSyncConfigOptions).mockClear()
    await act(() =>
      queryClient.refetchQueries({ queryKey: [...queryKeys.syncConfig.all, 'names'] }),
    )
    expect(listSyncConfigOptions).not.toHaveBeenCalled()

    // ...até o "Atualizar status".
    act(() => retryUnknownNames(queryClient))
    await waitFor(() =>
      expect(listSyncConfigOptions).toHaveBeenCalledWith(
        'tenants',
        expect.objectContaining({ ids: ['9'] }),
      ),
    )
  })

  it('editar com uma consulta em voo não pede de novo os ids que ela já está buscando', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      await gate
      const items = (params.ids ?? []).map((id) => ({ id, name: `Nome ${id}` }))
      return { items, total: items.length, limit: params.limit ?? 0, offset: 0, complete: true }
    })
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ ids }) => useOptionNames('tenants', ids), {
      wrapper,
      initialProps: { ids: ['1', '2'] },
    })
    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(1))

    rerender({ ids: ['1', '2', '3'] })
    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(2))
    release()

    await waitFor(() => expect(result.current.size).toBe(3))
    const asked = vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.ids)
    expect(asked).toEqual([['1', '2'], ['3']])
  })

  it('id reservado por uma consulta ainda em voo não é pedido de novo, mesmo passado o intervalo', async () => {
    const { queryClient, wrapper } = setup()
    // Reserva de 30 s atrás (pedaços em fila podem demorar mais que o intervalo).
    queryClient.setQueryData(queryKeys.syncConfig.nameAttempts('tenants'), {
      '9': { count: 0, at: Date.now() - 30_000, pending: true },
    })
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    const asked = vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.ids)
    expect(asked).toEqual([['7']])
  })

  it('servidor que ignora o filtro `ids` não faz ninguém virar desconhecido', async () => {
    // Página "qualquer": vem um id que nem foi pedido.
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [
        { id: '7', name: 'Nome 7' },
        { id: '999', name: 'Outro' },
      ],
      total: 2,
      limit: 50,
      offset: 0,
      complete: true,
    })
    const { queryClient, wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    const map = queryClient.getQueryData<Record<string, string | null>>(
      queryKeys.syncConfig.nameMap('tenants'),
    )
    expect(map).not.toHaveProperty('9')
  })

  it('"atualizar" volta a perguntar pelos desconhecidos', async () => {
    const lookup = vi.mocked(listSyncConfigOptions)
    lookup.mockResolvedValueOnce({
      items: [],
      total: 0,
      limit: 1,
      offset: 0,
      complete: true,
    })
    const { queryClient, wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('partners', ['404']), { wrapper })
    await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1))

    // O espelho alcançou: agora o backend conhece o id.
    lookup.mockResolvedValueOnce({
      items: [{ id: '404', name: 'Agora existe' }],
      total: 1,
      limit: 1,
      offset: 0,
      complete: true,
    })
    act(() => retryUnknownNames(queryClient))

    await waitFor(() => expect(result.current.get('404')).toBe('Agora existe'))
  })

  it('acrescentar um id só consulta o id novo', async () => {
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ ids }) => useOptionNames('tenants', ids), {
      wrapper,
      initialProps: { ids: ['7', '9'] },
    })
    await waitFor(() => expect(result.current.get('9')).toBe('Nome 9'))

    rerender({ ids: ['7', '9', '11'] })

    await waitFor(() => expect(result.current.get('11')).toBe('Nome 11'))
    expect(vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.ids)).toEqual([
      ['7', '9'],
      ['11'],
    ])
  })

  it('o nome de um item recém-escolhido vem do cache, sem consulta', () => {
    const { queryClient, wrapper } = setup()
    rememberOptionName(queryClient, 'tenants', { id: '7', name: 'PORTO ALTO RESORT' })

    const { result } = renderHook(() => useOptionNames('tenants', ['7']), { wrapper })

    expect(result.current.get('7')).toBe('PORTO ALTO RESORT')
    expect(listSyncConfigOptions).not.toHaveBeenCalled()
  })

  it('id que o backend não conhece fica sem nome, e nem edições o perguntam de novo', async () => {
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      const items = (params.ids ?? [])
        .filter((id) => id !== '404')
        .map((id) => ({ id, name: `Nome ${id}` }))
      return {
        items,
        total: items.length,
        limit: params.limit ?? 0,
        offset: 0,
        complete: true,
      }
    })
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ ids }) => useOptionNames('partners', ids), {
      wrapper,
      initialProps: { ids: ['404', '7'] },
    })
    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))

    rerender({ ids: ['404', '7', '9'] })
    await waitFor(() => expect(result.current.get('9')).toBe('Nome 9'))

    // Desconhecido é `null` (o backend disse que não conhece), não ausente.
    expect(result.current.get('404')).toBeNull()
    expect(vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.ids)).toEqual([
      ['404', '7'],
      ['9'],
    ])
  })
})
