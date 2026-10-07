import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listSyncConfigOptions, type SyncConfigOptionPage } from '../api/sync-config-api'
import {
  NAME_LOOKUP_LIMIT,
  NAME_LOOKUP_MAX_PAGES,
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

const option = (tseId: string, name = `Nome ${tseId}`) => ({ tseId, name, orphaned: false })

/** Uma página inteira: o servidor devolveu tudo o que casa com a busca. */
function page(items: ReturnType<typeof option>[]): SyncConfigOptionPage {
  return {
    items,
    total: items.length,
    limit: NAME_LOOKUP_LIMIT,
    offset: 0,
    intact: true,
    hasMore: false,
    complete: true,
  }
}

/**
 * Um espelho falso: a `search` casa o COMEÇO do id (como a API), e o id
 * '404' não existe nele.
 */
function mirror(ids: string[]) {
  return async (_dimension: unknown, params: { search?: string } = {}) =>
    page(ids.filter((id) => id.startsWith(params.search ?? '')).map((id) => option(id)))
}

const searched = () =>
  vi.mocked(listSyncConfigOptions).mock.calls.map(([, params]) => params?.search)

describe('useOptionNames', () => {
  beforeEach(() => {
    vi.mocked(listSyncConfigOptions).mockReset()
    vi.mocked(listSyncConfigOptions).mockImplementation(
      mirror(['7', '9', '11', '70', '153', '1530']),
    )
  })

  it('busca CADA id (a API não filtra por lista de ids) e casa o tseId exato', async () => {
    const { wrapper } = setup()

    const { result } = renderHook(() => useOptionNames('units', ['7', '153']), { wrapper })

    // A busca por '7' também traz o '70', e a por '153' o '1530': só o exato vale.
    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    await waitFor(() => expect(result.current.get('153')).toBe('Nome 153'))
    expect(result.current.size).toBe(2)
    expect(searched().sort()).toEqual(['153', '7'])
    expect(listSyncConfigOptions).toHaveBeenCalledWith('units', {
      search: '7',
      partnerTseId: undefined,
      limit: NAME_LOOKUP_LIMIT,
      offset: 0,
    })
  })

  it('tipos de brinde são buscados dentro do parceiro (`partnerTseId`)', async () => {
    const { wrapper } = setup()

    const { result } = renderHook(() => useOptionNames('gift-types', ['11'], '1026'), { wrapper })

    await waitFor(() => expect(result.current.get('11')).toBe('Nome 11'))
    expect(listSyncConfigOptions).toHaveBeenCalledWith('gift-types', {
      search: '11',
      partnerTseId: '1026',
      limit: NAME_LOOKUP_LIMIT,
      offset: 0,
    })
  })

  it('uma busca que falha não descarta os nomes das outras', async () => {
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      if (params.search === '9') throw new Error('falhou')
      return page([option(params.search!)])
    })
    const { wrapper } = setup()

    const { result } = renderHook(() => useOptionNames('units', ['7', '9', '11']), { wrapper })

    await waitFor(() => expect(result.current.size).toBe(2))
    // O que falhou fica sem nome (nem `null`); os outros chegaram.
    expect(result.current.has('9')).toBe(false)
  })

  it('resposta incompleta (servidor cortou abaixo do limite pedido) não marca o id como desconhecido', async () => {
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      ...page([option('70'), option('71')]),
      limit: 2, // o servidor não honrou o limite pedido
      intact: false,
      complete: false,
    })
    const { queryClient, wrapper } = setup()
    renderHook(() => useOptionNames('tenants', ['7']), { wrapper })

    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(
        queryClient.getQueryData<Record<string, { count: number }>>(
          queryKeys.syncConfig.nameAttempts('tenants'),
        )?.['7']?.count,
      ).toBe(1),
    )
    const map = queryClient.getQueryData<Record<string, string | null>>(
      queryKeys.syncConfig.nameMap('tenants'),
    )
    expect(map).not.toHaveProperty('7')
  })

  it('o id exato além da primeira página (busca curta, muitos casam) é achado nas seguintes', async () => {
    // A busca por '5' casa centenas de ids e nomes, ordenados por NOME: o
    // próprio '5' só vem na segunda página.
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      const offset = params.offset ?? 0
      const items =
        offset === 0
          ? Array.from({ length: NAME_LOOKUP_LIMIT }, (_, i) => option(`5${i}`, `Loja 5${i}`))
          : [option('5', 'Unidade Cinco')]
      return {
        ...page(items),
        total: NAME_LOOKUP_LIMIT + 1,
        offset,
        hasMore: offset === 0,
        complete: offset !== 0,
      }
    })
    const { wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('units', ['5']), { wrapper })

    await waitFor(() => expect(result.current.get('5')).toBe('Unidade Cinco'))
    expect(listSyncConfigOptions).toHaveBeenCalledWith('units', {
      search: '5',
      partnerTseId: undefined,
      limit: NAME_LOOKUP_LIMIT,
      offset: NAME_LOOKUP_LIMIT,
    })
  })

  it('servidor que corta o limite pedido: a página seguinte começa onde esta terminou', async () => {
    // Teto de 100 lá: a primeira página traz 0–99, e o id está na 150.
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => {
      const offset = params.offset ?? 0
      const items = Array.from({ length: 100 }, (_, i) =>
        offset + i === 150 ? option('5', 'Unidade Cinco') : option(`5${offset + i}`),
      )
      return {
        ...page(items),
        total: 300,
        limit: 100,
        offset,
        intact: false,
        hasMore: offset + 100 < 300,
        complete: false,
      }
    })
    const { wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('units', ['5']), { wrapper })

    await waitFor(() => expect(result.current.get('5')).toBe('Unidade Cinco'))
    expect(vi.mocked(listSyncConfigOptions).mock.calls.map(([, p]) => p?.offset)).toEqual([0, 100])
  })

  it('o teto de páginas esgotado sem o id é inconclusivo, não "desconhecido"', async () => {
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) => ({
      ...page([option('70'), option('71')]),
      total: 100_000, // sempre há mais
      offset: params.offset ?? 0,
      hasMore: true,
      complete: false,
    }))
    const { queryClient, wrapper } = setup()
    renderHook(() => useOptionNames('tenants', ['7']), { wrapper })

    await waitFor(() =>
      expect(
        queryClient.getQueryData<Record<string, { count: number }>>(
          queryKeys.syncConfig.nameAttempts('tenants'),
        )?.['7']?.count,
      ).toBe(1),
    )
    expect(listSyncConfigOptions).toHaveBeenCalledTimes(NAME_LOOKUP_MAX_PAGES)
    expect(
      queryClient.getQueryData<Record<string, string | null>>(
        queryKeys.syncConfig.nameMap('tenants'),
      ),
    ).not.toHaveProperty('7')
  })

  it('servidor que ignora a busca (vem item que não casa) não faz ninguém virar desconhecido', async () => {
    // Página "qualquer": nem o id começa com '9' nem o nome o contém.
    vi.mocked(listSyncConfigOptions).mockResolvedValue(page([option('7', 'PORTO')]))
    const { queryClient, wrapper } = setup()
    renderHook(() => useOptionNames('tenants', ['9']), { wrapper })

    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(
        queryClient.getQueryData<Record<string, { count: number }>>(
          queryKeys.syncConfig.nameAttempts('tenants'),
        )?.['9']?.count,
      ).toBe(1),
    )
    expect(
      queryClient.getQueryData<Record<string, string | null>>(
        queryKeys.syncConfig.nameMap('tenants'),
      ),
    ).not.toHaveProperty('9')
  })

  it('item cujo NOME contém o id casa com a busca: a página ainda vale como inteira', async () => {
    vi.mocked(listSyncConfigOptions).mockResolvedValue(page([option('5', 'Loja 9 de Julho')]))
    const { wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('partners', ['9']), { wrapper })

    await waitFor(() => expect(result.current.get('9')).toBeNull())
  })

  it('esgotadas as tentativas, para de perguntar SEM afirmar que o id é desconhecido', async () => {
    vi.mocked(listSyncConfigOptions).mockImplementation(async (_dimension, params = {}) =>
      params.search === '7'
        ? page([option('7')])
        : { ...page([]), limit: 1, intact: false, complete: false },
    )
    const { queryClient, wrapper } = setup()
    // O '9' já teve todas as tentativas menos uma, há muito tempo (está na vez).
    queryClient.setQueryData(queryKeys.syncConfig.nameAttempts('tenants'), {
      '9': { count: NAME_RETRY_LIMIT - 1, at: 0 },
    })
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    await waitFor(() =>
      expect(
        queryClient.getQueryData<Record<string, { count: number }>>(
          queryKeys.syncConfig.nameAttempts('tenants'),
        )?.['9']?.count,
      ).toBe(NAME_RETRY_LIMIT),
    )
    // Sem nome ("ID 9"), não `null`: uma queda não prova que o backend não conhece.
    expect(result.current.has('9')).toBe(false)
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
        expect.objectContaining({ search: '9' }),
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
      return page([option(params.search!)])
    })
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ ids }) => useOptionNames('tenants', ids), {
      wrapper,
      initialProps: { ids: ['1', '2'] },
    })
    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(2))

    rerender({ ids: ['1', '2', '3'] })
    await waitFor(() => expect(listSyncConfigOptions).toHaveBeenCalledTimes(3))
    release()

    await waitFor(() => expect(result.current.size).toBe(3))
    expect(searched()).toEqual(['1', '2', '3'])
  })

  it('id reservado por uma consulta ainda em voo não é pedido de novo, mesmo passado o intervalo', async () => {
    const { queryClient, wrapper } = setup()
    // Reserva de 30 s atrás (buscas em fila podem demorar mais que o intervalo).
    queryClient.setQueryData(queryKeys.syncConfig.nameAttempts('tenants'), {
      '9': { count: 0, at: Date.now() - 30_000, pending: true },
    })
    const { result } = renderHook(() => useOptionNames('tenants', ['7', '9']), { wrapper })

    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))
    expect(searched()).toEqual(['7'])
  })

  it('"atualizar" volta a perguntar pelos desconhecidos', async () => {
    const lookup = vi.mocked(listSyncConfigOptions)
    lookup.mockResolvedValueOnce(page([]))
    const { queryClient, wrapper } = setup()
    const { result } = renderHook(() => useOptionNames('partners', ['404']), { wrapper })
    await waitFor(() => expect(result.current.get('404')).toBeNull())

    // O espelho alcançou: agora o backend conhece o id.
    lookup.mockResolvedValueOnce(page([option('404', 'Agora existe')]))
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
    expect(searched()).toEqual(['7', '9', '11'])
  })

  it('o nome de um item recém-escolhido vem do cache, sem consulta', () => {
    const { queryClient, wrapper } = setup()
    rememberOptionName(queryClient, 'tenants', option('7', 'PORTO ALTO RESORT'))

    const { result } = renderHook(() => useOptionNames('tenants', ['7']), { wrapper })

    expect(result.current.get('7')).toBe('PORTO ALTO RESORT')
    expect(listSyncConfigOptions).not.toHaveBeenCalled()
  })

  it('id que o backend não conhece fica sem nome, e nem edições o perguntam de novo', async () => {
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ ids }) => useOptionNames('partners', ids), {
      wrapper,
      initialProps: { ids: ['404', '7'] },
    })
    await waitFor(() => expect(result.current.get('7')).toBe('Nome 7'))

    rerender({ ids: ['404', '7', '9'] })
    await waitFor(() => expect(result.current.get('9')).toBe('Nome 9'))

    // Desconhecido é `null` (a busca inteira não o trouxe), não ausente.
    expect(result.current.get('404')).toBeNull()
    expect(searched()).toEqual(['404', '7', '9'])
  })
})
