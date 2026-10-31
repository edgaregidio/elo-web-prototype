import { act, renderHook } from '@testing-library/react'
import { StrictMode, useEffect, useRef, type ReactNode } from 'react'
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

/**
 * Expõe `navigate` de DENTRO do mesmo `MemoryRouter` que o hook usa — é o
 * jeito de simular "clicar de novo no item do menu" (navegação real, que
 * muda `location.key`), diferente de `update()` do próprio hook.
 */
function navigableWrapper(initialEntry: string) {
  const navigateRef: { current: ReturnType<typeof useNavigate> | null } = { current: null }
  function CaptureNavigate({ children }: { children: ReactNode }) {
    navigateRef.current = useNavigate()
    return <>{children}</>
  }
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initialEntry]}>
      <CaptureNavigate>{children}</CaptureNavigate>
    </MemoryRouter>
  )
  return { Wrapper, navigateRef }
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

  /**
   * PP-425: clicar o cabeçalho de uma coluna DIFERENTE da que está ordenando
   * agora deve trocar de coluna e começar crescente — nunca continuar
   * alternando a direção da coluna anterior. `toggleSort` só compara `key`
   * contra o `sort` atual (`current === key ? '-key' : key`), então qualquer
   * chave diferente já cai no ramo ascendente — mas isso nunca tinha um
   * teste cobrindo DUAS chaves diferentes em sequência.
   */
  it('toggleSort trocando de coluna começa crescente na nova, não alterna a anterior', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => result.current.toggleSort('code'))
    expect(result.current.sort).toBe('code')
    act(() => result.current.toggleSort('status'))
    expect(result.current.sort).toBe('status')
    act(() => result.current.toggleSort('status'))
    expect(result.current.sort).toBe('-status')
    // Voltando para `code`: também crescente, não retoma o `-code` de antes
    // de trocar — a troca de coluna não guarda estado por coluna.
    act(() => result.current.toggleSort('code'))
    expect(result.current.sort).toBe('code')
  })

  /**
   * O primeiro clique numa coluna nova, sem nenhum `?sort=` ainda na URL —
   * `sort` cai no `config.defaultSort` (aqui `-issuedAt`, nunca a chave que
   * acabou de ser clicada), então o PRIMEIRO toggle de qualquer coluna
   * sempre começa crescente, igual ao caso acima com uma coluna já clicada.
   */
  it('o primeiro toggleSort, sem sort ainda na URL, começa crescente mesmo com um defaultSort diferente', () => {
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    expect(result.current.sort).toBe('-issuedAt')
    act(() => result.current.toggleSort('beneficiary.name'))
    expect(result.current.sort).toBe('beneficiary.name')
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

  // Corrida relatada em revisão: o timer do debounce de "BBB" (disparado pela
  // navegação externa) é cancelado pela digitação antes de disparar, então
  // `debouncedSearch` nunca passa por "BBB" — settla direto de volta em
  // "AAA", o MESMO texto de antes da navegação. Sem tratar isso, o efeito de
  // sincronização via (a string) via comparar só o texto concluiria "nada
  // mudou" e nunca reescreveria a URL, deixando-a presa em "BBB" enquanto o
  // campo e a consulta mostram "AAA".
  it('retyping the old text within the debounce window after an external nav still reconciles the URL', () => {
    const { result } = renderHook(
      () => ({ list: useListState(CONFIG), navigate: useNavigate(), location: useLocation() }),
      { wrapper: wrapperWithEntry('/vouchers?q=AAA&page=2') },
    )
    act(() => vi.advanceTimersByTime(350))

    act(() => result.current.navigate('/vouchers?q=BBB'))
    act(() => result.current.list.setSearch('AAA'))
    act(() => vi.advanceTimersByTime(350))

    expect(result.current.list.searchInput).toBe('AAA')
    expect(new URLSearchParams(result.current.location.search).get('q')).toBe('AAA')
    expect(result.current.list.queryParams.search).toBe('AAA')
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
  it('um establishment=undefined cru não bloqueia a restauração nem é persistido (PP-323)', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'establishment=abc-123&status=ALL')

    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?establishment=undefined'),
    })

    // O lixo não conta como parâmetro presente: os filtros salvos voltam, e o
    // valor restaurado não fica atrás do "undefined" na mesma chave.
    expect(result.current.filters).toMatchObject({ establishment: 'abc-123', status: 'ALL' })
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe(
      'establishment=abc-123&status=ALL',
    )
  })

  it('não grava na sessão a serialização de um valor ausente (PP-323)', () => {
    renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?establishment=null&status=ALL'),
    })
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('status=ALL')
  })

  it('clears a restored quick filter back to defaults without resurrecting it on pagination', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'status=ALL')
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    expect(result.current.filters.status).toBe('ALL')
    act(() => result.current.setFilter('status', 'AVAILABLE'))
    expect(result.current.filters.status).toBe('AVAILABLE')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBeNull()
    act(() => result.current.setPage(2))
    expect(result.current.filters.status).toBe('AVAILABLE')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('page=2')
  })

  it.each(['remove', 'clear'])('removes the last advanced filter using %s', (action) => {
    window.sessionStorage.setItem('list-state:/vouchers', 'establishment=abc-123')
    const { result } = renderHook(() => useListState(CONFIG), { wrapper })
    act(() => {
      if (action === 'remove') result.current.setFilter('establishment', null)
      else result.current.clearAdvancedFilters()
    })
    expect(result.current.filters.establishment).toBeUndefined()
    expect(result.current.activeFilterCount).toBe(0)
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBeNull()
  })

  it('merges restored managed params with the URL and excludes unrelated stored params', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'status=ALL&tracking=old')
    const { result } = renderHook(
      () => ({
        state: useListState(CONFIG),
        location: useLocation(),
      }),
      { wrapper: wrapperWithEntry('/vouchers?foo=bar') },
    )
    expect(result.current.state.filters.status).toBe('ALL')
    expect(new URLSearchParams(result.current.location.search).get('foo')).toBe('bar')
    expect(new URLSearchParams(result.current.location.search).has('tracking')).toBe(false)
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('status=ALL')
    act(() => result.current.state.setFilter('status', 'AVAILABLE'))
    expect(result.current.location.search).toBe('?foo=bar')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBeNull()
  })

  it('persists only managed parameters from an explicit deep link', () => {
    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?foo=bar&status=ALL'),
    })
    expect(result.current.filters.status).toBe('ALL')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('status=ALL')
  })

  it('keeps persisting when a mount effect changes the restored URL', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'status=ALL')
    const { result } = renderHook(
      () => {
        const state = useListState(CONFIG)
        const changed = useRef(false)
        const { setFilter } = state
        useEffect(() => {
          if (changed.current) return
          changed.current = true
          setFilter('status', 'CONSUMED')
        }, [setFilter])
        return state
      },
      { wrapper },
    )
    expect(result.current.filters.status).toBe('CONSUMED')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('status=CONSUMED')
    act(() => result.current.setPage(3))
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('status=CONSUMED&page=3')
  })

  it('restores once in StrictMode and allows clearing afterwards', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'status=ALL')
    const strictWrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>
        <MemoryRouter initialEntries={['/vouchers']}>{children}</MemoryRouter>
      </StrictMode>
    )
    const { result } = renderHook(() => useListState(CONFIG), { wrapper: strictWrapper })
    expect(result.current.filters.status).toBe('ALL')
    act(() => result.current.setFilter('status', 'AVAILABLE'))
    expect(result.current.filters.status).toBe('AVAILABLE')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBeNull()
  })

  it('restores the new route when the hook remains mounted across paths', () => {
    window.sessionStorage.setItem('list-state:/vouchers', 'q=first&status=ALL')
    window.sessionStorage.setItem('list-state:/users', 'q=second&establishment=other')
    const { result } = renderHook(
      () => ({
        state: useListState(CONFIG),
        navigate: useNavigate(),
      }),
      { wrapper },
    )
    act(() => result.current.navigate('/users'))
    expect(result.current.state.filters.establishment).toBe('other')
    expect(result.current.state.filters.status).toBe('AVAILABLE')
    expect(result.current.state.searchInput).toBe('second')
    act(() => vi.advanceTimersByTime(350))
    expect(result.current.state.queryParams.search).toBe('second')
    expect(window.sessionStorage.getItem('list-state:/vouchers')).toBe('q=first&status=ALL')
    act(() => {
      result.current.state.clearAdvancedFilters()
      result.current.state.setSearch('')
    })
    act(() => vi.advanceTimersByTime(350))
    expect(window.sessionStorage.getItem('list-state:/users')).toBeNull()
  })

  it('can disable persistence for a list in a detail page', () => {
    window.sessionStorage.setItem('list-state:/partners/abc', 'page=4')
    const { result } = renderHook(() => useListState({ ...CONFIG, persist: false }), {
      wrapper: wrapperWithEntry('/partners/abc'),
    })
    expect(result.current.page).toBe(1)
    act(() => result.current.setPage(2))
    expect(result.current.page).toBe(2)
    expect(window.sessionStorage.getItem('list-state:/partners/abc')).toBe('page=4')
  })

  it('continues to use URL state when sessionStorage is unavailable', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    try {
      const { result } = renderHook(() => useListState(CONFIG), { wrapper })
      act(() => result.current.setFilter('status', 'ALL'))
      expect(result.current.filters.status).toBe('ALL')
    } finally {
      spy.mockRestore()
    }
  })

  it('um filtro com a serialização de um valor ausente não é filtro (PP-323)', () => {
    for (const ausente of ['undefined', 'null']) {
      const { result, unmount } = renderHook(() => useListState({ ...CONFIG, persist: false }), {
        wrapper: wrapperWithEntry(`/vouchers?establishment=${ausente}&status=ALL`),
      })
      expect(result.current.filters).toEqual({ status: 'ALL' })
      expect(result.current.queryParams).not.toHaveProperty('establishment')
      expect(result.current.activeFilterCount).toBe(0)
      unmount()
    }
  })
})

describe('useListState — initial (valor gravado de verdade na URL)', () => {
  const CONFIG_INITIAL = {
    filters: ['status', 'period'] as const,
    initial: { status: 'CONSUMED', period: '2026-09' },
    defaultLimit: 20,
  }

  it('sem nada no endereço, grava initial na URL e defaultsReady fica true', () => {
    const { result } = renderHook(() => useListState(CONFIG_INITIAL), { wrapper })
    expect(result.current.filters).toMatchObject({ status: 'CONSUMED', period: '2026-09' })
    expect(result.current.defaultsReady).toBe(true)
  })

  it('um filtro explícito no endereço vence o initial', () => {
    const { result } = renderHook(() => useListState(CONFIG_INITIAL), {
      wrapper: wrapperWithEntry('/vouchers?status=VALIDATED&period=2026-01'),
    })
    expect(result.current.filters).toMatchObject({ status: 'VALIDATED', period: '2026-01' })
    expect(result.current.defaultsReady).toBe(true)
  })

  it('um filtro com a serialização de um valor ausente recebe o initial (PP-323)', () => {
    // Lido como presente, `period=undefined` tornava a entrada "não limpa": o
    // initial não era gravado e a consulta saía sem período nenhum.
    for (const ausente of ['undefined', 'null']) {
      const { result, unmount } = renderHook(() => useListState(CONFIG_INITIAL), {
        wrapper: wrapperWithEntry(`/vouchers?status=${ausente}&period=${ausente}`),
      })
      expect(result.current.filters).toEqual({ status: 'CONSUMED', period: '2026-09' })
      expect(result.current.defaultsReady).toBe(true)
      unmount()
    }
  })

  it('limpar um filtro depois do initial aplicado remove de verdade, não reaplica', () => {
    const { result } = renderHook(() => useListState(CONFIG_INITIAL), { wrapper })
    expect(result.current.filters.status).toBe('CONSUMED')

    act(() => result.current.setFilter('status', null))

    expect(result.current.filters.status).toBeUndefined()
    // O outro, que ninguém tocou, continua no initial.
    expect(result.current.filters.period).toBe('2026-09')
  })

  it('clearAdvancedFilters não é desfeito mesmo que a URL fique inteiramente vazia', () => {
    const { result } = renderHook(() => useListState(CONFIG_INITIAL), { wrapper })
    expect(result.current.filters).toMatchObject({ status: 'CONSUMED', period: '2026-09' })

    act(() => result.current.clearAdvancedFilters())

    // Sem isto, o reseed de `initial` reagiria à URL vazia como "entrada
    // nova" e desfaria o clique em "Limpar filtros" na hora.
    expect(result.current.filters).toEqual({})
  })

  it('renavegar para a MESMA rota sem desmontar (location.key muda) reaplica initial', () => {
    const { Wrapper, navigateRef } = navigableWrapper(
      '/financeiro/detalhado?status=VALIDATED&period=2026-01',
    )
    const { result } = renderHook(() => useListState(CONFIG_INITIAL), { wrapper: Wrapper })
    expect(result.current.filters).toMatchObject({ status: 'VALIDATED', period: '2026-01' })

    // O que o clique de novo no item do menu faz: navegar pro mesmo path,
    // sem query string, SEM desmontar o componente (mesma instância do hook).
    act(() => navigateRef.current!('/financeiro/detalhado'))

    expect(result.current.filters).toMatchObject({ status: 'CONSUMED', period: '2026-09' })
  })

  it('maxLimit limita o limit lido da URL a [1, maxLimit] e mantém a página', () => {
    const over = renderHook(() => useListState({ ...CONFIG, maxLimit: 100 }), {
      wrapper: wrapperWithEntry('/vouchers?limit=200&page=3'),
    })
    expect(over.result.current.limit).toBe(100)
    expect(over.result.current.page).toBe(3)
    expect(over.result.current.queryParams).toMatchObject({ limit: 100, offset: 200 })

    const negative = renderHook(() => useListState({ ...CONFIG, maxLimit: 100 }), {
      wrapper: wrapperWithEntry('/vouchers?limit=-5'),
    })
    expect(negative.result.current.limit).toBe(1)
  })

  it('page fracionária na URL vira inteiro (o offset nunca sai fracionário)', () => {
    const { result } = renderHook(() => useListState(CONFIG), {
      wrapper: wrapperWithEntry('/vouchers?page=2.5&limit=10'),
    })
    expect(result.current.page).toBe(2)
    expect(result.current.queryParams).toMatchObject({ offset: 10 })
  })

  it('page que não é um inteiro seguro (Infinity, 1e20) volta à 1', () => {
    for (const raw of ['Infinity', '1e20']) {
      const { result } = renderHook(() => useListState(CONFIG), {
        wrapper: wrapperWithEntry(`/vouchers?page=${raw}&limit=10`),
      })
      expect(result.current.page).toBe(1)
    }
  })
})
