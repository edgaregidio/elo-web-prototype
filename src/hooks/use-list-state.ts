import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import {
  LIST_STATE_PREFIX,
  readStoredListState,
  writeStoredListState,
  removeStoredListState,
} from '../lib/list-state-storage'
import { useDebouncedValue } from './use-debounced-value'
import { isAbsentSerialization, presentParam } from '../lib/search-params'

export interface UseListStateConfig {
  /** Advanced/quick filter param names this page serializes to the URL. */
  filters: readonly string[]
  /** Disable session persistence for lists embedded in detail pages. */
  persist?: boolean
  /** Params whose ABSENCE means this default (e.g. { status: 'AVAILABLE' }). */
  defaults?: Record<string, string>
  /**
   * Valores gravados de verdade na URL quando ela chega "limpa" — sem
   * NENHUM destes parâmetros — seja no mount ou ao renavegar para a MESMA
   * rota sem desmontar (ex.: clicar de novo no item do menu lateral, que o
   * React Router trata como uma nova entrada de histórico mesmo sem troca
   * de componente). Diferente de `defaults`: aqui o valor é escrito na URL,
   * então limpar o filtro depois significa "nenhum", não "volta ao padrão" —
   * e `defaultsReady` fica `false` entre a URL chegar limpa e o valor ser
   * gravado, para a tela não consultar com o recorte errado nesse intervalo.
   */
  initial?: Record<string, string>
  /** Filter names excluded from chips/activeFilterCount (quick filters). */
  quickFilters?: readonly string[]
  /**
   * Para um filtro em `filters`, os únicos valores que a URL pode escrever
   * nele. Um valor fora da lista (link velho, navegação direta, URL editada
   * à mão) é tratado como se o filtro não estivesse presente — nunca entra em
   * `filters`/`queryParams`, nunca conta em `activeFilterCount` — sem a tela
   * precisar de um efeito próprio para reescrever a URL.
   */
  filterOptions?: Partial<Record<string, readonly string[]>>
  /** Espera da busca digitada antes de ir à URL e à consulta (padrão do hook: 350 ms). */
  searchDebounceMs?: number
  defaultSort?: string
  defaultLimit?: number // 10
  /**
   * Teto do `limit` que a API aceita: o valor da URL é limitado a
   * [1, maxLimit] ao ser lido, para um link editado à mão (`?limit=200`) não
   * virar um 400 permanente. Sem ele, o limit da URL passa como veio.
   */
  maxLimit?: number
}

export interface ListState {
  searchInput: string
  setSearch(value: string): void
  filters: Record<string, string>
  /**
   * Writes a filter and goes back to page 1, unless `keepPage` (a silent
   * cleanup that does not change what the query returns).
   */
  setFilter(name: string, value: string | null, options?: { keepPage?: boolean }): void
  clearAdvancedFilters(): void
  activeFilterCount: number
  sort: string | undefined
  toggleSort(key: string): void
  page: number
  setPage(page: number): void
  limit: number
  setLimit(limit: number): void
  queryParams: Record<string, string | number>
  /**
   * `false` só no instante em que a URL chegou "limpa" e `initial` ainda não
   * foi gravado nela. Sem `initial` configurado, é sempre `true`. A tela usa
   * para não deixar a consulta disparar sobre `filters` vazios.
   */
  defaultsReady: boolean
}

export function useListState(config: UseListStateConfig): ListState {
  const { filters: filterNames, defaults = {}, quickFilters = [] } = config
  const defaultLimit = config.defaultLimit ?? 10
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const storageKey = config.persist === false ? null : `${LIST_STATE_PREFIX}${location.pathname}`
  const managedFilterKey = filterNames.join('\0')
  const managedParamNames = useMemo(
    () => ['q', 'sort', 'page', 'limit', ...filterNames],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [managedFilterKey],
  )
  // Capture storage once per route entry. After any navigation commit the
  // URL wins, including an empty URL produced by clearing the last filter.
  const createEntry = () => {
    const saved =
      storageKey && !hasManagedParams(searchParams, managedParamNames)
        ? readStoredListState(storageKey)
        : null
    const restored = pickManagedParams(new URLSearchParams(saved ?? ''), managedParamNames)
    const params = new URLSearchParams(searchParams)
    // Sem isto, restaurar `establishment=X` ao lado de um `establishment=undefined`
    // cru deixaria os dois na URL, e `.get` leria o primeiro — o lixo (PP-323).
    for (const name of managedParamNames) {
      if (params.getAll(name).some(isAbsentSerialization)) {
        const kept = params.getAll(name).filter((value) => !isAbsentSerialization(value))
        params.delete(name)
        kept.forEach((value) => params.append(name, value))
      }
    }
    restored.forEach((value, name) => params.append(name, value))
    return { storageKey, locationKey: location.key, params, restore: restored.size > 0 }
  }
  const [entry, setEntry] = useState(createEntry)
  const activeEntry = entry.storageKey === storageKey ? entry : createEntry()
  if (entry !== activeEntry) {
    setEntry(activeEntry)
  }
  const isRestoring = activeEntry.restore && activeEntry.locationKey === location.key
  const effectiveSearchParams = isRestoring ? activeEntry.params : searchParams

  /**
   * Latest config, read inside callbacks instead of closing over
   * `filterNames`/`defaults`/`quickFilters` directly. Callers commonly pass
   * inline array/object literals, which would otherwise change identity
   * every render and defeat memoization of `setFilter`/`clearAdvancedFilters`.
   */
  const configRef = useRef(config)
  useEffect(() => {
    configRef.current = config
  })

  // Local echo of `q` so typing is immediate; the URL follows debounced.
  const [search, setSearchInput] = useState(() => ({
    storageKey,
    value: effectiveSearchParams.get('q') ?? '',
  }))
  if (search.storageKey !== storageKey) {
    setSearchInput({ storageKey, value: effectiveSearchParams.get('q') ?? '' })
  }
  const searchInput = search.value
  const debounced = useDebouncedValue(search, config.searchDebounceMs)
  const debouncedSearch =
    debounced.storageKey === storageKey
      ? debounced.value.trim()
      : (effectiveSearchParams.get('q') ?? '')
  const setSearch = useCallback(
    (value: string) => setSearchInput({ storageKey, value }),
    [storageKey],
  )

  /**
   * Follow `q` changes that come from outside this hook (C1, PP-98): the
   * global search navigates to the SAME route with a new `?q=` (e.g. from
   * /vouchers to /vouchers?q=8583G2), the page does not remount, and the
   * local echo would otherwise keep the old text and write it back over the
   * URL. Our own writes always set `q` to `debouncedSearch`, so a new URL `q`
   * that differs from it came from elsewhere and replaces the local text.
   * Adjusted during render (the "previous value in state" pattern) rather
   * than in an effect, so there is no frame showing the stale text.
   */
  const urlQ = effectiveSearchParams.get('q') ?? ''
  const [lastSeenUrlQ, setLastSeenUrlQ] = useState(urlQ)
  if (urlQ !== lastSeenUrlQ) {
    setLastSeenUrlQ(urlQ)
    if (urlQ !== debouncedSearch) setSearchInput({ storageKey, value: urlQ })
  }

  /**
   * Tracks the params our own writes intend to produce. React Router's
   * `setSearchParams` closes over the render-time `searchParams` snapshot
   * (not a live ref) and calls `navigate()` directly rather than queuing a
   * composable state update, so two synchronous calls in the same handler
   * (e.g. applying several filters at once) would each read the SAME stale
   * snapshot and the second call would silently discard the first. Basing
   * every write on this ref instead of on react-router's functional-updater
   * argument keeps synchronous multi-field writes cumulative.
   */
  const searchParamsRef = useRef(searchParams)
  useEffect(() => {
    searchParamsRef.current = effectiveSearchParams
  }, [effectiveSearchParams])

  useEffect(() => {
    if (isRestoring) setSearchParams(activeEntry.params, { replace: true })
  }, [activeEntry.params, isRestoring, setSearchParams])

  useEffect(() => {
    if (!storageKey || isRestoring) return
    const managed = pickManagedParams(searchParams, managedParamNames)
    if (managed.size) writeStoredListState(storageKey, managed.toString())
    else removeStoredListState(storageKey)
  }, [isRestoring, managedParamNames, searchParams, storageKey])

  /**
   * A query string que a última escrita de `update()` pediu, até o efeito que
   * reage à navegação resultante consumi-la — é o que diferencia "a URL ficou
   * sem `initial` porque o PRÓPRIO hook limpou um campo" (não reaplicar) de
   * "a URL chegou sem `initial` porque é uma entrada nova" (reaplicar). Toda
   * escrita do hook passa por `update()`, então é o único ponto que precisa
   * marcar.
   *
   * A string gravada, e não um booleano: o efeito só trata a navegação como
   * nossa quando a URL que ele vê É a que foi escrita. Com um booleano, a
   * segunda passada que o StrictMode dá no efeito de `initial` — mesma
   * `location.key`, URL ainda limpa, navegação ainda não comitada — lia a
   * flag deixada pela primeira, concluía "escrita nossa" e liberava a
   * consulta sobre a URL vazia: exatamente a passada sem filtro nenhum que
   * `initial` existe para impedir. `null` é "nenhuma escrita pendente"
   * (`''` é uma escrita legítima: limpar o último filtro).
   */
  const ownUpdateRef = useRef<string | null>(null)

  /** Every write goes through here: mutate a copy, drop `page` unless kept. */
  const update = useCallback(
    (mutate: (next: URLSearchParams) => void, keepPage = false) => {
      const next = new URLSearchParams(searchParamsRef.current)
      mutate(next)
      if (!keepPage) next.delete('page')
      searchParamsRef.current = next
      ownUpdateRef.current = next.toString()
      setSearchParams(next, { replace: true })
    },
    [setSearchParams],
  )

  /**
   * `update` changes identity whenever react-router's `setSearchParams` does
   * (on every location change), so without `handledDebouncedRef` the effect
   * below would also re-run — and re-decide whether to write — on every
   * navigation, including outside ones that must NOT be answered by writing
   * the (still-debouncing) old text back (C1).
   */
  const handledDebouncedRef = useRef(debounced)
  useEffect(() => {
    // Gated on the `debounced` OBJECT identity, not on the `debouncedSearch`
    // STRING: `useDebouncedValue` hands back a fresh object every time its
    // timer actually fires, even when the settled text happens to repeat a
    // value already seen (e.g. an outside `?q=` arrives, and the operator
    // retypes the OLD text within the same debounce window — the timer
    // restarts and settles back to it). Gating on the string would see that
    // repeat as "nothing changed" and skip, leaving the URL on the outside
    // value forever. `update` changing identity on every navigation (ours
    // and outside ones alike) still only re-runs this effect; it does not by
    // itself re-trigger the write below, since `debounced` has not moved.
    if (handledDebouncedRef.current === debounced) return
    handledDebouncedRef.current = debounced
    // Only write (and drop `page`) when the search actually differs from the
    // URL — on mount `debouncedSearch` already equals the URL's `q`, and
    // writing unconditionally would silently reset a deep-linked `page`.
    const currentQ = searchParamsRef.current.get('q') ?? ''
    if (currentQ === debouncedSearch) return
    update((next) => {
      if (debouncedSearch) next.set('q', debouncedSearch)
      else next.delete('q')
    })
  }, [debounced, debouncedSearch, update])

  const filterOptions = config.filterOptions
  const filters = useMemo(() => {
    const resolved: Record<string, string> = {}
    for (const name of filterNames) {
      const raw = presentParam(effectiveSearchParams, name)
      const allowed = filterOptions?.[name]
      const value = raw !== null && (!allowed || allowed.includes(raw)) ? raw : defaults[name]
      if (value) resolved[name] = value
    }
    return resolved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSearchParams, filterOptions])

  const initial = config.initial
  /** Nenhum dos parâmetros de `initial` está na URL — o sinal de entrada nova. */
  const isCleanEntry = useMemo(() => {
    if (!initial) return false
    return Object.keys(initial).every((name) => !presentParam(effectiveSearchParams, name))
  }, [effectiveSearchParams, initial])

  /**
   * A `location.key` para a qual a decisão sobre `initial` já foi tomada.
   *
   * Uma chave, e não um booleano: a URL muda NO RENDER (o React Router entrega
   * a nova `location` antes de qualquer efeito rodar), e um booleano que só o
   * efeito corrige ainda diria `true` nesse render — tempo suficiente para a
   * consulta disparar sobre a URL limpa (clicar de novo no item do menu saía
   * com a consulta sem filtro nenhum antes da certa). Comparar com a chave
   * atual faz toda navegação nova nascer "não pronta" até o efeito decidir.
   */
  const [readyKey, setReadyKey] = useState<string | null>(() =>
    !initial || !isCleanEntry ? location.key : null,
  )
  const defaultsReady = !initial || readyKey === location.key

  useEffect(() => {
    if (!initial) return

    // `readyKey` sincroniza com a navegação do React Router — um sistema
    // externo a este componente, não um valor derivável do render — então as
    // chamadas abaixo são exatamente o padrão que a regra tenta evitar
    // (cascata a partir de outro estado), só que aqui a cascata É o ponto:
    // cada navegação externa pode mudar a decisão.

    // A navegação que acabou de comitar foi uma escrita NOSSA (setFilter,
    // clearAdvancedFilters, paginação, busca...) — mesmo que o resultado
    // pareça "limpo" (ex.: `clearAdvancedFilters` apagando o último filtro
    // que restava), não é uma entrada nova e não deve reaplicar `initial`.
    // "Nossa" só quando a URL em tela é a que foi escrita: uma passada
    // repetida do efeito ANTES da navegação comitar (StrictMode) ainda vê a
    // URL anterior e cai nos ramos abaixo, que são idempotentes.
    if (
      ownUpdateRef.current !== null &&
      ownUpdateRef.current === effectiveSearchParams.toString()
    ) {
      ownUpdateRef.current = null
      setReadyKey(location.key)
      return
    }

    if (!isCleanEntry) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadyKey(location.key)
      return
    }

    // Entrada nova (mount, ou renavegação para a mesma rota sem desmontar —
    // `location.key` muda nos dois casos): grava `initial` de verdade antes
    // de liberar a consulta, para ela nunca ver `filters` vazio. A escrita é
    // uma navegação com chave nova, e é ela que o próximo passe libera.
    update((next) => {
      for (const [name, value] of Object.entries(initial)) {
        if (!presentParam(next, name)) next.set(name, value)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])

  const setFilter = useCallback(
    (name: string, value: string | null, options?: { keepPage?: boolean }) => {
      const currentDefaults = configRef.current.defaults ?? {}
      update((next) => {
        if (!value || value === currentDefaults[name]) next.delete(name)
        else next.set(name, value)
      }, options?.keepPage)
    },
    [update],
  )

  const clearAdvancedFilters = useCallback(() => {
    const currentFilterNames = configRef.current.filters
    const currentQuickFilters = configRef.current.quickFilters ?? []
    update((next) => {
      for (const name of currentFilterNames) {
        if (!currentQuickFilters.includes(name)) next.delete(name)
      }
    })
  }, [update])

  const activeFilterCount = filterNames.filter((name) => {
    if (quickFilters.includes(name)) return false
    const value = presentParam(effectiveSearchParams, name)
    if (!value || value === defaults[name]) return false
    const allowed = filterOptions?.[name]
    return !allowed || allowed.includes(value)
  }).length

  const sort = effectiveSearchParams.get('sort') ?? config.defaultSort
  const toggleSort = useCallback(
    (key: string) => {
      update((next) => {
        const current = next.get('sort') ?? config.defaultSort
        next.set('sort', current === key ? `-${key}` : key)
      })
    },
    [update, config.defaultSort],
  )

  // Inteiro seguro: `?page=2.5`, `Infinity` ou `1e20` dariam um offset que a
  // API recusa (400) para sempre.
  const rawPage = Math.trunc(Number(effectiveSearchParams.get('page') ?? '1'))
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : 1
  const setPage = useCallback(
    (value: number) => update((next) => next.set('page', String(value)), true),
    [update],
  )

  const rawLimit =
    Number(effectiveSearchParams.get('limit') ?? String(defaultLimit)) || defaultLimit
  const limit =
    config.maxLimit === undefined
      ? rawLimit
      : Math.min(config.maxLimit, Math.max(1, Math.trunc(rawLimit)))
  const setLimit = useCallback(
    (value: number) => update((next) => next.set('limit', String(value))),
    [update],
  )

  const queryParams = useMemo(() => {
    const params: Record<string, string | number> = {
      limit,
      offset: (page - 1) * limit,
      ...filters,
    }
    // The URL's `q` (not the debounced echo) drives the query, so an outside
    // navigation to `?q=X` queries X at once instead of after the debounce.
    // Typing still reaches it debounced, because the URL follows debounced.
    const search = urlQ.trim()
    if (search) params.search = search
    if (sort) params.sort = sort
    return params
  }, [limit, page, filters, urlQ, sort])

  return {
    searchInput,
    setSearch,
    filters,
    setFilter,
    clearAdvancedFilters,
    activeFilterCount,
    sort,
    toggleSort,
    page,
    setPage,
    defaultsReady,
    limit,
    setLimit,
    queryParams,
  }
}

function hasManagedParams(
  searchParams: URLSearchParams,
  managedParamNames: readonly string[],
): boolean {
  // Um `establishment=undefined` cru não é um parâmetro gerenciado presente:
  // contá-lo bloquearia a restauração dos filtros salvos na sessão (PP-323).
  return managedParamNames.some((name) => presentParam(searchParams, name) !== null)
}

function pickManagedParams(params: URLSearchParams, names: readonly string[]): URLSearchParams {
  const managed = new URLSearchParams()
  params.forEach((value, name) => {
    // Não persiste nem restaura a serialização de um valor ausente (PP-323).
    if (names.includes(name) && !isAbsentSerialization(value)) managed.append(name, value)
  })
  return managed
}
