import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueries, type UseQueryResult } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNERS_LIST } from './nav-items'
import { useWorkContext } from '../../features/context/use-work-context'
import { withCompany } from '../../features/context/with-company'
import { useDebouncedValue } from '../../hooks/use-debounced-value'
import { getVoucher, listVouchers } from '../../features/vouchers/api/vouchers-api'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import { listEstablishments } from '../../features/establishments/api/establishments-api'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import { listBeneficiaries } from '../../features/beneficiaries/api/beneficiaries-api'
import { legacyPresetFor } from '../../features/beneficiaries/components/beneficiary-list-presets'
import {
  companyProfileOf,
  type Beneficiary,
} from '../../features/beneficiaries/types/beneficiary.types'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'

/**
 * Alfabeto real do código do voucher — espelha `VOUCHER_CODE_ALPHABET` de
 * apps/voucher-api/src/voucher/voucher-code.ts (sem I, O, 0 e 1, que se
 * confundem). Nomes como RAQUEL ainda cabem nele, por isso texto com forma
 * de código NÃO desliga a busca por nome (I5, PP-98).
 */
const VOUCHER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_RE = new RegExp(`^[${VOUCHER_CODE_ALPHABET}]{6}$`, 'i')
const SEARCH_DEBOUNCE_MS = 300
const SEARCH_LIMIT = 5
const LISTBOX_ID = 'global-search-listbox'

type ResultGroupKey = 'vouchers' | 'partners' | 'beneficiaries'

interface ResultItem {
  id: string
  group: ResultGroupKey
  label: string
  sublabel?: string
  to: string
}

const GROUP_LABELS: Record<ResultGroupKey, string> = {
  vouchers: 'Vouchers',
  partners: 'Parceiros',
  beneficiaries: 'Beneficiários',
}

/**
 * Destino de um voucher encontrado: a listagem filtrada pelo código, na aba
 * "Todos" (`status=ALL`, o sentinela da UI de Vouchers). Sem ele a lista abre
 * em Disponível e um voucher consumido/expirado parece não existir (I1).
 */
function voucherDestination(code: string): string {
  return `/vouchers?q=${encodeURIComponent(code)}&status=ALL`
}

function voucherItem(voucher: Voucher): ResultItem {
  const beneficiary = voucher.beneficiary?.name ?? voucher.beneficiaryName ?? undefined
  // Sem `canConsumeByCode` a API omite o código (PP-593): o resultado se
  // identifica pelo casal e leva direto ao voucher.
  if (!voucher.code) {
    return {
      id: `vouchers-${voucher.id}`,
      group: 'vouchers',
      label: beneficiary ?? 'Voucher',
      sublabel: voucher.benefit?.name ?? voucher.benefitName ?? undefined,
      to: `/vouchers/${voucher.id}`,
    }
  }
  return {
    id: `vouchers-${voucher.id}`,
    group: 'vouchers',
    label: voucher.code,
    sublabel: beneficiary,
    to: voucherDestination(voucher.code),
  }
}

function partnerItem(establishment: Establishment): ResultItem {
  return {
    id: `partners-${establishment.id}`,
    group: 'partners',
    label: establishment.name,
    sublabel: establishment.city,
    to: `/parceiros/${establishment.id}`,
  }
}

/**
 * Destino por tipo de beneficiário (spec §3.2): casal → Casais; PJ
 * classificado como funcionário → Funcionários; demais PJ → PJ.
 * `legacyPresetFor` (fonte única com o redirect legado de `/beneficiaries`
 * em `routes.tsx`) decide pelo `kind`, não pela presença do perfil: uma PJ
 * legada sem perfil ainda é PJ e não pode abrir Casais. `q` leva o nome,
 * igual ao que `useListState` das telas de Brindes já lê da URL.
 */
function beneficiaryDestination(beneficiary: Beneficiary): string {
  const q = encodeURIComponent(beneficiary.name)
  const classification = companyProfileOf(beneficiary)?.classification ?? null
  const preset = legacyPresetFor(beneficiary.kind, classification)
  return `${preset.path}?q=${q}`
}

function beneficiaryItem(beneficiary: Beneficiary): ResultItem {
  return {
    id: `beneficiaries-${beneficiary.id}`,
    group: 'beneficiaries',
    label: beneficiary.name,
    sublabel: beneficiary.email ?? undefined,
    to: beneficiaryDestination(beneficiary),
  }
}

interface ResultGroup {
  key: ResultGroupKey
  label: string
  isPending: boolean
  isError: boolean
  items: ResultItem[]
}

function groupFrom<T>(
  key: ResultGroupKey,
  allowed: boolean,
  query: UseQueryResult<{ items: T[] }>,
  toItem: (raw: T) => ResultItem,
  stale: boolean,
): ResultGroup | null {
  if (!allowed) return null
  const isPending = query.isPending || stale
  const isError = !stale && query.isError
  // Só o que o render mostra entra em `items` (e daí em `flatItems`, que as
  // setas percorrem): um refetch que falha mantém o `data` velho em cache,
  // mas o grupo exibe "Falha ao buscar" — esses itens não estão na tela.
  // Durante o debounce (`stale`), `data` também é da busca anterior.
  const visible = !isPending && !isError
  return {
    key,
    label: GROUP_LABELS[key],
    isPending,
    isError,
    items: visible ? (query.data?.items ?? []).map(toItem) : [],
  }
}

/**
 * Busca global do cabeçalho (spec §3.2): todo texto com 2+ caracteres busca
 * vouchers, parceiros e beneficiários em paralelo, só nas chamadas que a
 * permissão do usuário libera; um erro num grupo não derruba os outros. Texto
 * com forma de código de voucher ainda ganha o atalho: Enter (sem resultado
 * destacado) abre o voucher direto, e num 404 os grupos seguem na tela.
 */
interface GlobalSearchProps {
  /**
   * Avisa quando o campo expande/recolhe no celular, para o cabeçalho dar a
   * linha inteira à busca e esconder o ContextBar enquanto ela está aberta
   * (I2, PP-98). Em sm+ o campo está sempre visível e o aviso não muda nada.
   */
  onExpandedChange?: (expanded: boolean) => void
}

export function GlobalSearch({ onExpandedChange }: GlobalSearchProps = {}) {
  const navigate = useNavigate()
  // A empresa já validada pelo WorkContextProvider, nunca o `?empresa` cru:
  // um valor recusado (ou ainda não validado) não pode ir adiante no destino.
  // Só uma escolha desta sessão vai na URL (mesma regra do `contextHref`,
  // review do #87): a empresa que veio do padrão ou da guardada, levada no
  // link, seria capturada na volta como escolha explícita.
  const { companyId, companyExplicit } = useWorkContext()
  const { can } = usePermission()
  const canVouchers = can('canReadQrCodeAndCode')
  // O backend guarda TODO /establishments com `canManageMasterData` (no nível
  // da classe do controller); a busca segue o backend para nunca gerar 403
  // (C2, PP-98). Desde a PP-101 o menu/rota da lista de Parceiros exigem a
  // mesma permissão (só o detalhe `/parceiros/:id` segue com PARTNERS_READ,
  // que também aceita `canReviewStatements` — o único outro flag que o
  // handler de `GET /establishments/:id` troca pela classe, ver nav-items.ts).
  const canPartners = can(PARTNERS_LIST)
  const canBeneficiaries = can('canManageMasterData')

  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  // Abaixo do breakpoint sm o campo fica recolhido num botão de ícone; em
  // sm+ o campo inline sempre aparece (a classe `sm:flex` do wrapper cobre
  // isso), então este estado só importa no celular (fix round 1, item 2).
  const [isFieldOpen, setIsFieldOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [codeMessage, setCodeMessage] = useState<string | null>(null)
  const [isLookingUpCode, setIsLookingUpCode] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // Sinaliza pro `useLayoutEffect` abaixo "quando `isFieldOpen` virar true,
  // foca" — só quando a abertura veio de uma ação explícita de expandir
  // (botão recolhido ou Ctrl+K), nunca um re-render qualquer que também
  // deixe `isFieldOpen` true (fix round 2).
  const focusOnOpenRef = useRef(false)
  // Texto atual (aparado) e trava da consulta do código, lidos DEPOIS do
  // `await` de `runCodeLookup`: o estado capturado pela closure já estaria
  // velho, e um segundo Enter no mesmo tick ainda veria `isLookingUpCode`
  // false.
  const latestTrimmedRef = useRef('')
  const lookingUpRef = useRef(false)

  const trimmed = query.trim()
  useEffect(() => {
    latestTrimmedRef.current = trimmed
  }, [trimmed])
  const isCodeShaped = CODE_RE.test(trimmed)
  // Só quem pode ler voucher ganha o atalho do código (dica + Enter abre o
  // voucher). A busca por nome/grupo roda SEMPRE, também para texto com
  // forma de código: um nome como RAQUEL cabe no alfabeto (I5, PP-98).
  const isCode = isCodeShaped && canVouchers
  const searchEligible = trimmed.length >= 2
  const debounced = useDebouncedValue(searchEligible ? trimmed : '', SEARCH_DEBOUNCE_MS)

  const searchParamsFor = (search: string) => ({ search, limit: SEARCH_LIMIT })

  // Cada tecla digitada começa uma consulta nova, sem seleção nem mensagem
  // de código velhas — direto no handler (não num efeito), pra não encadear
  // um segundo render a cada letra.
  const handleQueryChange = (value: string) => {
    setQuery(value)
    // Reabre o painel: depois de Escape ou de navegar (`goTo`), `isOpen`
    // fica false com o campo ainda focado — sem isso, digitar uma busca
    // nova não mostra nada até o usuário sair do campo e voltar.
    setIsOpen(true)
    setCodeMessage(null)
    setActiveIndex(-1)
  }

  const [vouchersQuery, partnersQuery, beneficiariesQuery] = useQueries({
    queries: [
      {
        queryKey: queryKeys.vouchers.list(searchParamsFor(debounced)),
        queryFn: () => listVouchers(searchParamsFor(debounced)),
        enabled: canVouchers && debounced.length >= 2,
      },
      {
        queryKey: queryKeys.establishments.list(searchParamsFor(debounced)),
        queryFn: () => listEstablishments(searchParamsFor(debounced)),
        enabled: canPartners && debounced.length >= 2,
      },
      {
        queryKey: queryKeys.beneficiaries.list(searchParamsFor(debounced)),
        queryFn: () => listBeneficiaries(searchParamsFor(debounced)),
        enabled: canBeneficiaries && debounced.length >= 2,
      },
    ],
  })

  // Enquanto o debounce não alcançou o texto atual, os grupos ainda vêm da
  // consulta do texto ANTERIOR — tratados como pendentes (sem `items`), para
  // as setas/Enter não escolherem um resultado que não é da busca na tela.
  const debounceStale = debounced !== (searchEligible ? trimmed : '')

  // Nem `groups` nem `flatItems` memoizam de verdade: `useQueries` devolve
  // objetos novos a cada render, então os dois recalculariam de qualquer
  // jeito — um `useMemo` aqui só fingia economizar. `indexById`, montado uma
  // vez por render, troca o `flatItems.findIndex(...)` por item (O(n²) no
  // total) por uma consulta O(1).
  const groups: ResultGroup[] = [
    groupFrom('vouchers', canVouchers, vouchersQuery, voucherItem, debounceStale),
    groupFrom('partners', canPartners, partnersQuery, partnerItem, debounceStale),
    groupFrom(
      'beneficiaries',
      canBeneficiaries,
      beneficiariesQuery,
      beneficiaryItem,
      debounceStale,
    ),
  ].filter((group): group is ResultGroup => group !== null)

  const flatItems = groups.flatMap((group) => group.items)
  const indexById = new Map(flatItems.map((item, index) => [item.id, index]))

  // `activeIndex` é posição, não identidade: se um grupo resolve depois dos
  // outros (ou um refetch esvazia um grupo), `flatItems` muda de tamanho/
  // ordem sem nenhuma tecla ser apertada, e o índice destacado passa a
  // apontar para outro item. `handleQueryChange` já zera a cada tecla; isto
  // cobre toda vez que a LISTA muda por conta própria.
  const flatIds = flatItems.map((item) => item.id).join('\0')
  const [lastFlatIds, setLastFlatIds] = useState(flatIds)
  if (lastFlatIds !== flatIds) {
    setLastFlatIds(flatIds)
    if (activeIndex !== -1) setActiveIndex(-1)
  }

  const showPanel = isOpen && trimmed.length > 0

  const goTo = (to: string) => {
    navigate(withCompany(to, companyExplicit ? companyId : null))
    setIsOpen(false)
    setQuery('')
    setActiveIndex(-1)
    // Recolhe o campo no celular depois de navegar (fix round 2) — sem
    // isso ele ficava visualmente expandido na tela de destino.
    setIsFieldOpen(false)
  }

  /**
   * Abre o voucher pelo código. Uma consulta por vez (Enter repetido não
   * dispara outra nem navega duas vezes), e o resultado só vale se o texto
   * ainda for o mesmo código: digitando durante a consulta, um 404 atrasado
   * não aparece sob o texto novo e um sucesso atrasado não navega por cima
   * da busca nova.
   */
  const runCodeLookup = async (code: string) => {
    if (!canVouchers || lookingUpRef.current) return
    lookingUpRef.current = true
    setIsLookingUpCode(true)
    setCodeMessage(null)
    const isStale = () => latestTrimmedRef.current.toUpperCase() !== code
    try {
      await getVoucher(code)
      if (!isStale()) goTo(voucherDestination(code))
    } catch (err) {
      if (isStale()) return
      setCodeMessage(
        err instanceof ApiError && err.status === 404
          ? 'Nenhum voucher com esse código'
          : 'Falha ao buscar',
      )
      // Só reabre se o campo ainda estiver focado: um blur já recolheu o
      // campo (celular) e fechou o painel de propósito, e um 404/erro
      // chegando depois não pode reabrir um listbox solto sobre a tela sem
      // o campo visível para fechá-lo.
      if (document.activeElement === inputRef.current) setIsOpen(true)
    } finally {
      lookingUpRef.current = false
      setIsLookingUpCode(false)
    }
  }

  /**
   * Expande o campo recolhido (celular) e foca — usado pelo botão de ícone e
   * pelo Ctrl/Cmd+K. NÃO foca direto aqui: logo depois de `setIsFieldOpen(true)`
   * o wrapper do campo ainda carrega a classe `hidden` (`display:none`) do
   * render anterior — o React só troca pra `flex` no commit seguinte, que
   * ainda não aconteceu neste ponto síncrono do handler. Focar um elemento
   * `display:none` é um no-op em navegador de verdade (o jsdom não reforça
   * essa regra, por isso o bug passou pelos testes da rodada anterior). Por
   * isso o foco de verdade sai daqui e vai pro `useLayoutEffect` abaixo, que
   * só roda DEPOIS do commit que tira o `hidden` (fix round 2). Quando o
   * campo já está aberto (sm+, ou já expandido no celular), focar aqui é
   * seguro porque não há transição de `display` nenhuma pra esperar.
   */
  const expandAndFocus = useCallback(() => {
    if (isFieldOpen) {
      inputRef.current?.focus()
      return
    }
    focusOnOpenRef.current = true
    setIsFieldOpen(true)
  }, [isFieldOpen])

  // Só foca depois que `isFieldOpen` vira true POR UMA AÇÃO DE EXPANDIR
  // (`focusOnOpenRef`) — nunca por, digamos, o próprio campo ganhando foco
  // por outro caminho (`onFocus` também seta `isFieldOpen`), o que re-focaria
  // um elemento que já está focado sem necessidade.
  useLayoutEffect(() => {
    if (isFieldOpen && focusOnOpenRef.current) {
      focusOnOpenRef.current = false
      inputRef.current?.focus()
    }
  }, [isFieldOpen])

  useEffect(() => {
    onExpandedChange?.(isFieldOpen)
  }, [isFieldOpen, onExpandedChange])

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setQuery('')
      setIsOpen(false)
      setActiveIndex(-1)
      setCodeMessage(null)
      setIsFieldOpen(false)
      return
    }
    if (event.key === 'ArrowDown') {
      if (flatItems.length === 0) return
      event.preventDefault()
      setIsOpen(true)
      setActiveIndex((current) => (current + 1) % flatItems.length)
      return
    }
    if (event.key === 'ArrowUp') {
      if (flatItems.length === 0) return
      event.preventDefault()
      setIsOpen(true)
      setActiveIndex((current) => (current - 1 + flatItems.length) % flatItems.length)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      // Um resultado destacado pelas setas vence; senão, texto com forma de
      // código tenta abrir o voucher (num 404 os grupos seguem na tela).
      const active = activeIndex >= 0 ? flatItems[activeIndex] : undefined
      if (active) {
        goTo(active.to)
        return
      }
      if (isCode) void runCodeLookup(trimmed.toUpperCase())
    }
  }

  // Ctrl/Cmd+K foca o campo de qualquer lugar da tela (spec §3.2); no
  // celular também expande o campo recolhido (fix round 1, item 2), pelo
  // mesmo `expandAndFocus` do botão de ícone — com campo já aberto, foca na
  // hora; recolhido, marca a intenção e deixa o `useLayoutEffect` focar
  // depois do commit que revela o campo (fix round 2).
  useEffect(() => {
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        expandAndFocus()
      }
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  }, [expandAndFocus])

  // Clique fora fecha o painel e recolhe o campo no celular, sem limpar o
  // texto digitado.
  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current?.contains(event.target as Node)) return
      setIsOpen(false)
      setIsFieldOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isOpen])

  const activeItemId = activeIndex >= 0 ? flatItems[activeIndex]?.id : undefined

  return (
    <div
      ref={containerRef}
      data-slot="search"
      data-expanded={isFieldOpen}
      className={`relative ${isFieldOpen ? 'flex-1 min-w-0 sm:flex-none' : ''}`}
    >
      {/* Abaixo de sm o campo fica recolhido neste botão; em sm+ ele nunca
          aparece (`sm:hidden`) porque o campo já vem inline. */}
      <button
        type="button"
        aria-label="Buscar"
        onClick={expandAndFocus}
        // `hidden` e `inline-flex` são mutuamente exclusivos aqui: com as duas
        // classes juntas o Tailwind v4 deixa `inline-flex` vencer e o botão
        // continuava visível, empilhado sobre o campo expandido (visto só no
        // navegador de verdade a 360 px; o jsdom não aplica o CSS).
        className={`${isFieldOpen ? 'hidden' : 'inline-flex'} h-10 w-10 items-center
          justify-center rounded-xl border border-border text-text-muted transition-colors
          hover:text-primary sm:hidden`}
      >
        <Search aria-hidden="true" size={18} />
      </button>

      <div
        className={`relative items-center ${isFieldOpen ? 'flex w-full' : 'hidden'} sm:flex
          sm:w-52 md:w-64`}
      >
        <Search
          aria-hidden="true"
          size={16}
          className="pointer-events-none absolute left-3 text-text-muted"
        />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Buscar"
          aria-expanded={showPanel}
          aria-haspopup="listbox"
          aria-controls={showPanel ? LISTBOX_ID : undefined}
          aria-autocomplete="list"
          aria-activedescendant={activeItemId}
          placeholder="Buscar (Ctrl+K)"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          onFocus={() => {
            setIsOpen(true)
            setIsFieldOpen(true)
          }}
          // Sair do campo sempre recolhe no celular (o texto fica, e reabrir
          // o restaura): com texto ele ficava expandido e o cabeçalho mantinha
          // o ContextBar escondido até o usuário apagar tudo à mão — e
          // celular não tem Escape. Os resultados não roubam o foco
          // (`onMouseDown` com `preventDefault`), então clicar num deles não
          // passa por aqui. Fecha o painel também: sem isso, saída por Tab
          // (desktop) ou pelo fechamento do teclado virtual (mobile, sem
          // `mousedown`) deixava o listbox aberto sobre a tela sem campo
          // visível para fechá-lo.
          onBlur={() => {
            setIsOpen(false)
            setIsFieldOpen(false)
          }}
          onKeyDown={handleKeyDown}
          className="h-10 w-full rounded-xl border border-border bg-input pl-9 pr-3 text-sm
            text-text-base outline-none transition-colors focus:border-primary"
        />
        {isLookingUpCode && (
          <Loader2
            aria-hidden="true"
            size={14}
            className="absolute right-3 animate-spin text-text-muted"
          />
        )}
      </div>

      {showPanel && (
        // Abaixo de sm o painel ocupa a largura do cabeçalho (1rem de cada lado)
        // e começa logo abaixo dele (top-20 = altura do nav), em vez de se
        // prender à borda direita do campo — a 360 px isso deixava parte dele
        // fora da tela (I2, PP-98). O `fixed` aqui é relativo ao <nav>, não à
        // tela: o `backdrop-blur` do nav cria um containing block para
        // descendentes fixed. No celular o nav é largura total e fica no topo
        // (sticky), então o resultado medido é o mesmo. Em sm+ volta a ficar
        // preso ao campo.
        <ul
          id={LISTBOX_ID}
          role="listbox"
          aria-label="Resultados da busca"
          className="fixed left-4 right-4 top-20 z-50 mt-1 max-h-80 overflow-y-auto rounded-xl
            border border-border bg-card p-2 shadow-lg sm:absolute sm:left-auto sm:right-0
            sm:top-auto sm:w-80"
        >
          {isCode && (
            <li role="presentation" className="px-2 py-2 text-sm font-bold text-text-muted">
              {codeMessage ?? `Pressione Enter para abrir o voucher ${trimmed.toUpperCase()}`}
            </li>
          )}
          {!searchEligible ? (
            <li role="presentation" className="px-2 py-2 text-sm font-bold text-text-muted">
              Digite ao menos 2 caracteres
            </li>
          ) : groups.length === 0 ? (
            <li role="presentation" className="px-2 py-2 text-sm font-bold text-text-muted">
              Nenhuma busca disponível para o seu perfil
            </li>
          ) : (
            groups.map((group) => (
              <li key={group.key} role="presentation" className="mb-1 last:mb-0">
                <div role="group" aria-label={group.label}>
                  <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    {group.label}
                  </p>
                  {group.isPending && (
                    <p className="px-2 py-1 text-sm text-text-muted">Buscando...</p>
                  )}
                  {group.isError && (
                    <p className="px-2 py-1 text-sm font-bold text-red-500">Falha ao buscar</p>
                  )}
                  {!group.isPending && !group.isError && group.items.length === 0 && (
                    <p className="px-2 py-1 text-sm text-text-muted">Nenhum resultado</p>
                  )}
                  {!group.isPending &&
                    !group.isError &&
                    group.items.map((item) => {
                      const flatIndex = indexById.get(item.id) ?? -1
                      return (
                        <div
                          key={item.id}
                          id={item.id}
                          role="option"
                          aria-selected={flatIndex === activeIndex}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => goTo(item.to)}
                          className={`cursor-pointer rounded-lg px-2 py-2 text-sm font-bold text-text-base ${
                            flatIndex === activeIndex ? 'bg-primary/10 text-primary' : ''
                          }`}
                        >
                          <div className="truncate">{item.label}</div>
                          {item.sublabel && (
                            <div className="truncate text-xs font-medium text-text-muted">
                              {item.sublabel}
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
