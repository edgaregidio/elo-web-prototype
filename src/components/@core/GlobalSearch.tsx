import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueries, type UseQueryResult } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { withCompany } from '../../features/context/with-company'
import { useDebouncedValue } from '../../hooks/use-debounced-value'
import { getVoucher, listVouchers } from '../../features/vouchers/api/vouchers-api'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import { listEstablishments } from '../../features/establishments/api/establishments-api'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import { listBeneficiaries } from '../../features/beneficiaries/api/beneficiaries-api'
import { companyProfileOf, type Beneficiary } from '../../features/beneficiaries/types/beneficiary.types'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'
import { PARTNERS_READ } from './nav-items'

/** 6 caracteres alfanuméricos — o formato do código do voucher (spec §3.2). */
const CODE_RE = /^[A-Z0-9]{6}$/i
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

function voucherItem(voucher: Voucher): ResultItem {
  return {
    id: `vouchers-${voucher.id}`,
    group: 'vouchers',
    label: voucher.code,
    sublabel: voucher.beneficiary?.name ?? voucher.beneficiaryName ?? undefined,
    to: `/vouchers?q=${encodeURIComponent(voucher.code)}`,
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
 * classificado como funcionário → Funcionários; demais PJ → PJ. `q` leva o
 * nome, igual ao que `useListState` das telas de Brindes já lê da URL.
 */
function beneficiaryDestination(beneficiary: Beneficiary): string {
  const q = encodeURIComponent(beneficiary.name)
  const companyProfile = companyProfileOf(beneficiary)
  if (!companyProfile) return `/brindes/casais?q=${q}`
  if (companyProfile.classification === 'EMPLOYEE') return `/brindes/funcionarios?q=${q}`
  return `/brindes/pj?q=${q}`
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
): ResultGroup | null {
  if (!allowed) return null
  return {
    key,
    label: GROUP_LABELS[key],
    isPending: query.isPending,
    isError: query.isError,
    items: (query.data?.items ?? []).map(toItem),
  }
}

/**
 * Busca global do cabeçalho (spec §3.2): um código de 6 caracteres no Enter
 * abre o voucher direto; texto livre busca vouchers, parceiros e
 * beneficiários em paralelo, só nas chamadas que a permissão do usuário
 * libera. Um erro num grupo não derruba os outros.
 */
export function GlobalSearch() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const companyId = searchParams.get('empresa')
  const { can } = usePermission()
  const canVouchers = can('canReadQrCodeAndCode')
  const canPartners = can(PARTNERS_READ)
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

  const trimmed = query.trim()
  const isCodeShaped = CODE_RE.test(trimmed)
  // Sem `canReadQrCodeAndCode` um texto de 6 caracteres alfanuméricos não
  // conta como código: vira busca livre normal em vez de silenciosamente não
  // fazer nada (fix round 1, item 1) — sem isso um usuário sem essa
  // permissão perdia a busca de Parceiros/Beneficiários para qualquer texto
  // com essa forma.
  const isCode = isCodeShaped && canVouchers
  const searchEligible = !isCode && trimmed.length >= 2
  const debounced = useDebouncedValue(searchEligible ? trimmed : '', SEARCH_DEBOUNCE_MS)

  const searchParamsFor = (search: string) => ({ search, limit: SEARCH_LIMIT })

  // Cada tecla digitada começa uma consulta nova, sem seleção nem mensagem
  // de código velhas — direto no handler (não num efeito), pra não encadear
  // um segundo render a cada letra.
  const handleQueryChange = (value: string) => {
    setQuery(value)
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

  const groups = useMemo(
    () =>
      [
        groupFrom('vouchers', canVouchers, vouchersQuery, voucherItem),
        groupFrom('partners', canPartners, partnersQuery, partnerItem),
        groupFrom('beneficiaries', canBeneficiaries, beneficiariesQuery, beneficiaryItem),
      ].filter((group): group is ResultGroup => group !== null),
    [canVouchers, canPartners, canBeneficiaries, vouchersQuery, partnersQuery, beneficiariesQuery],
  )

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups])

  const showPanel = isOpen && trimmed.length > 0

  const goTo = (to: string) => {
    navigate(withCompany(to, companyId))
    setIsOpen(false)
    setQuery('')
    setActiveIndex(-1)
  }

  const runCodeLookup = async (code: string) => {
    if (!canVouchers) return
    setIsLookingUpCode(true)
    setCodeMessage(null)
    try {
      await getVoucher(code)
      goTo(`/vouchers?q=${encodeURIComponent(code)}`)
    } catch (err) {
      setIsOpen(true)
      setCodeMessage(
        err instanceof ApiError && err.status === 404
          ? 'Nenhum voucher com esse código'
          : 'Falha ao buscar',
      )
    } finally {
      setIsLookingUpCode(false)
    }
  }

  const expandAndFocus = () => {
    setIsFieldOpen(true)
    inputRef.current?.focus()
  }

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
      if (isCode) {
        void runCodeLookup(trimmed.toUpperCase())
        return
      }
      const active = activeIndex >= 0 ? flatItems[activeIndex] : undefined
      if (active) goTo(active.to)
    }
  }

  // Ctrl/Cmd+K foca o campo de qualquer lugar da tela (spec §3.2); no
  // celular também expande o campo recolhido (fix round 1, item 2). Chama
  // `setIsFieldOpen`/`inputRef.current.focus()` direto (não `expandAndFocus`)
  // para o efeito não precisar de `expandAndFocus` na lista de dependências —
  // os dois são estáveis entre renders.
  useEffect(() => {
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setIsFieldOpen(true)
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  }, [])

  // Clique fora fecha o painel, sem limpar o texto digitado.
  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current?.contains(event.target as Node)) return
      setIsOpen(false)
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
      className="relative"
    >
      {/* Abaixo de sm o campo fica recolhido neste botão; em sm+ ele nunca
          aparece (`sm:hidden`) porque o campo já vem inline. */}
      <button
        type="button"
        aria-label="Buscar"
        onClick={expandAndFocus}
        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border
          border-border text-text-muted transition-colors hover:text-primary sm:hidden
          ${isFieldOpen ? 'hidden' : ''}`}
      >
        <Search aria-hidden="true" size={18} />
      </button>

      <div
        className={`relative items-center ${isFieldOpen ? 'flex' : 'hidden'} w-36 sm:flex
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
          onBlur={() => {
            if (trimmed === '') setIsFieldOpen(false)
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
        <ul
          id={LISTBOX_ID}
          role="listbox"
          aria-label="Resultados da busca"
          className="absolute right-0 z-50 mt-1 max-h-80 w-72 overflow-y-auto rounded-xl
            border border-border bg-card p-2 shadow-lg sm:w-80"
        >
          {codeMessage ? (
            <li role="presentation" className="px-2 py-2 text-sm font-bold text-text-muted">
              {codeMessage}
            </li>
          ) : isCode ? (
            <li role="presentation" className="px-2 py-2 text-sm font-bold text-text-muted">
              Pressione Enter para abrir o voucher {trimmed.toUpperCase()}
            </li>
          ) : !searchEligible ? (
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
                  <p className="px-2 pb-1 pt-2 text-[10px] font-black uppercase tracking-widest text-text-muted">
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
                      const flatIndex = flatItems.findIndex((flat) => flat.id === item.id)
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
