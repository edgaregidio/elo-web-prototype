import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react'
import clsx from 'clsx'
import { Building2, Calendar, ChevronDown, Store } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { currentPeriod, isValidPeriod } from './current-period'
import { useWorkContext } from './use-work-context'

/**
 * Os gatilhos do cabeçalho em três partes — exibição, padding e o resto —
 * para as variantes trocarem uma parte inteira em vez de editar a string.
 * Trocar (não somar) importa: no Tailwind v4 duas classes da mesma
 * propriedade disputam pela ordem do CSS gerado, não pela ordem no atributo.
 */
const TRIGGER_DISPLAY = 'inline-flex'
const TRIGGER_PADDING = 'px-3'
const TRIGGER_BASE =
  'items-center gap-1.5 rounded-xl border border-border bg-card py-2 ' +
  'text-xs font-bold text-text-base outline-none transition-colors hover:border-primary/40 ' +
  'cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border'

const TRIGGER_CLASS = clsx(TRIGGER_DISPLAY, TRIGGER_PADDING, TRIGGER_BASE)

/**
 * O aviso desabilitado "Filtro de sala em breve" não filtra nada até a
 * PP-105; abaixo de sm ele some para o cabeçalho caber em 360 px. `hidden` e
 * `sm:inline-flex` no lugar do `inline-flex` base, que no Tailwind v4
 * venceria o `hidden`.
 */
const UNIT_PLACEHOLDER_CLASS = clsx('hidden sm:inline-flex', TRIGGER_PADDING, TRIGGER_BASE)

/**
 * Empresa (seletor) e período: padding menor abaixo de sm, para caberem ao
 * lado da busca a 360 px — no lugar do `px-3`, não somado a ele.
 */
const COMPACT_TRIGGER_CLASS = clsx(TRIGGER_DISPLAY, 'px-2 sm:px-3', TRIGGER_BASE)

const OPTIONS_CLASS =
  'z-50 max-h-60 w-max min-w-[12rem] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-border ' +
  'bg-card p-1 shadow-lg outline-none'

const LISTBOX_ANCHOR = { to: 'bottom start' as const, gap: 4, padding: 12 }

const OPTION_CLASS =
  'cursor-pointer select-none rounded-lg px-3 py-2 text-xs font-bold text-text-base data-focus:bg-primary/10 data-selected:text-primary'

/** Todas as empresas do catálogo (`all-allowed`): representada como `id: null`. */
const ALL_COMPANIES_OPTION = { id: null as string | null, name: 'Todas as empresas' }

/** O nome da empresa quando não há nada para escolher (`fixed`, ou `all-allowed` sem catálogo). */
function CompanyLabel({ name }: { name: string }) {
  return (
    <span
      className="inline-flex min-w-0 items-center gap-1.5 px-1 text-xs font-bold text-text-muted"
      title={name}
    >
      <Building2 size={14} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  )
}

function CompanySelector() {
  const { mode, companies, companyId, setCompanyId, supports } = useWorkContext()

  // Estabelecimento: não há empresa para escolher nem para nomear (o
  // contexto não carrega o nome do estabelecimento).
  if (mode === 'establishment') return null

  // Um vínculo só: nada a escolher, mas o usuário ainda precisa ver em qual
  // empresa está trabalhando.
  if (mode === 'fixed') {
    const name = companies[0]?.name
    if (!name) return null
    return <CompanyLabel name={name} />
  }

  // Pagana sem vínculo sem catálogo (sem `canViewCompanyStructure`, ou o
  // catálogo ainda carregando/com erro): não há o que escolher além de
  // "Todas as empresas", então só o nome, como no modo `fixed`.
  if (mode === 'all-allowed' && companies.length === 0) {
    return <CompanyLabel name={ALL_COMPANIES_OPTION.name} />
  }

  const options = mode === 'all-allowed' ? [ALL_COMPANIES_OPTION, ...companies] : companies
  const selected = options.find((option) => option.id === companyId)

  // Nenhuma API aceita empresa até a PP-105: mostra a empresa atual, mas
  // desabilitado (como a sala), para não fingir que filtra.
  if (!supports.company) {
    // Mesmo invólucro `min-w-0 max-w-full` do seletor habilitado: a 360 px o
    // nome trunca numa linha dentro do slot do contexto.
    return (
      <div className="min-w-0 max-w-full">
        <button
          type="button"
          disabled
          aria-label="Empresa"
          title="Filtro de empresa em breve"
          className={clsx(COMPACT_TRIGGER_CLASS, 'max-w-full')}
        >
          <Building2 size={14} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 max-w-[10rem] truncate">{selected?.name ?? 'Empresa'}</span>
        </button>
      </div>
    )
  }

  return (
    <Listbox value={companyId} onChange={setCompanyId}>
      {/* `min-w-0 max-w-full` até o texto: no celular o nome trunca numa linha
          dentro do slot do contexto, em vez de passar por cima da busca. */}
      <div className="relative min-w-0 max-w-full">
        <ListboxButton aria-label="Empresa" className={clsx(COMPACT_TRIGGER_CLASS, 'max-w-full')}>
          <Building2 size={14} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 max-w-[10rem] truncate">{selected?.name ?? 'Empresa'}</span>
          <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
        </ListboxButton>
        <ListboxOptions anchor={LISTBOX_ANCHOR} className={OPTIONS_CLASS}>
          {options.map((option) => (
            <ListboxOption key={option.id ?? '__all__'} value={option.id} className={OPTION_CLASS}>
              {option.name}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  )
}

function UnitSelector() {
  const { mode, companyId, units, unitIds, setUnitIds, supports, unitsLoading } = useWorkContext()

  // Sem empresa selecionável (estabelecimento) ou "Todas as empresas": não
  // há sala para restringir.
  if (mode === 'establishment' || companyId === null) return null

  // Nenhuma API aceita sala até a PP-105: aparece, mas desabilitada, para
  // não fingir que filtra.
  if (!supports.unit) {
    return (
      <button
        type="button"
        disabled
        title="Filtro de sala em breve"
        className={UNIT_PLACEHOLDER_CLASS}
      >
        <Store size={14} aria-hidden="true" className="shrink-0" />
        <span className="whitespace-nowrap">Filtro de sala em breve</span>
      </button>
    )
  }

  if (unitsLoading) {
    return (
      <button type="button" disabled className={TRIGGER_CLASS}>
        <Store size={14} aria-hidden="true" className="shrink-0" />
        <span className="whitespace-nowrap">Carregando salas...</span>
      </button>
    )
  }

  const label = unitIds.length > 0 ? `${unitIds.length} sala(s)` : 'Todas as salas'

  return (
    <Listbox value={unitIds} onChange={setUnitIds} multiple>
      <div className="relative">
        <ListboxButton aria-label="Sala" className={TRIGGER_CLASS}>
          <Store size={14} aria-hidden="true" className="shrink-0" />
          <span className="max-w-[10rem] truncate">{label}</span>
          <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
        </ListboxButton>
        <ListboxOptions anchor={LISTBOX_ANCHOR} className={OPTIONS_CLASS}>
          {units.map((unit) => (
            <ListboxOption key={unit.id} value={unit.id} className={OPTION_CLASS}>
              {unit.name}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  )
}

/**
 * A pausa depois de um mês plausível no campo antes de aplicá-lo sem blur:
 * curta o bastante para a escolha no calendário parecer imediata, longa o
 * bastante para não aplicar um mês no meio da digitação.
 */
const PICK_APPLY_DELAY_MS = 400

function PeriodSelector() {
  const { period, setPeriod, supports } = useWorkContext()
  const inputRef = useRef<HTMLInputElement>(null)

  // Sem `?periodo=` numa tela que ainda assim mostra um mês certo
  // (Relatórios): o campo mostra esse mês, só para exibição — não escreve
  // nada na URL até o usuário de fato escolher um período.
  const displayValue = period ?? (supports.periodDefaultsToCurrentMonth ? currentPeriod() : '')

  // O campo edita um rascunho: digitando o ano, o `<input type="month">`
  // passa por `0002-03`, `0020-03`, `0202-03`... e cada um viraria uma
  // navegação e uma consulta. Aplica ao sair do campo (blur), com Enter, ou
  // sozinho depois de uma pausa curta quando o rascunho já é um mês
  // plausível — que é o que o calendário nativo produz: no Chrome/Edge,
  // escolher um mês nele só dispara `onChange`, o foco volta ao campo e o
  // blur não acontece (review do #86). Quando o período muda por fora (URL,
  // voltar), o rascunho acompanha.
  const [draft, setDraft] = useState(displayValue)
  const [syncedValue, setSyncedValue] = useState(displayValue)
  if (displayValue !== syncedValue) {
    setSyncedValue(displayValue)
    setDraft(displayValue)
  }

  // O `setPeriod`/`period` da ÚLTIMA renderização: o adiado roda depois de
  // outras navegações, e o `setPeriod` antigo montaria a URL a partir do
  // snapshot da sua renderização.
  const latest = useRef({ period, setPeriod })
  useEffect(() => {
    latest.current = { period, setPeriod }
  })
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelPending = () => {
    if (pending.current) clearTimeout(pending.current)
    pending.current = null
  }
  useEffect(() => cancelPending, [])

  // Sem tela que saiba usar período: some, para não parecer que filtra.
  if (!supports.period) return null

  const commit = (input: HTMLInputElement) => {
    cancelPending()
    const value = input.value
    // Vazio de verdade é limpar o filtro; vazio com `badInput` é um mês pela
    // metade (um segmento apagado), que não deve limpar nada.
    const clearing = value === '' && !input.validity.badInput
    const next = clearing ? null : isValidPeriod(value) ? value : undefined
    // Ano implausível ou mês incompleto: volta ao período em vigor.
    if (next === undefined) {
      setDraft(displayValue)
      return
    }
    // Comparado com `period` (o que está de fato na URL), não com
    // `displayValue` (o que o campo MOSTRA, que em Relatórios é o mês
    // atual mesmo sem filtro escolhido): sem isto, limpar um período que já
    // era `null` virava um `setPeriod(null)` que não muda nada — nem a URL
    // nem `displayValue` — e o campo ficava vazio na tela enquanto o resumo
    // continuava usando o mês atual por baixo. E escolher explicitamente o
    // mês atual (que já é igual a `displayValue`) nunca chegava a gravar
    // `?periodo=`, então não seguia pelo `contextHref` para outra tela.
    if (next === period) {
      setDraft(displayValue)
      return
    }
    setPeriod(next)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit(event.currentTarget)
  }

  const openPicker = () => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    try {
      input.showPicker?.()
    } catch {
      // Navegadores sem suporte a showPicker ou bloqueio de segurança mantêm foco normal.
    }
  }

  return (
    // Clicar em qualquer ponto do botão abre o calendário nativo via `showPicker()`.
    <label
      onClick={openPicker}
      className={clsx(COMPACT_TRIGGER_CLASS, 'max-w-full cursor-pointer')}
    >
      <Calendar size={14} aria-hidden="true" className="hidden shrink-0 sm:block" />
      <span className="sr-only">Período</span>
      <input
        ref={inputRef}
        type="month"
        aria-label="Período"
        value={draft}
        onChange={(event) => {
          const value = event.target.value
          setDraft(value)
          cancelPending()
          if (!isValidPeriod(value)) return
          pending.current = setTimeout(() => {
            pending.current = null
            if (value !== latest.current.period) latest.current.setPeriod(value)
          }, PICK_APPLY_DELAY_MS)
        }}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={handleKeyDown}
        className="w-[7.5rem] cursor-pointer border-none bg-transparent p-0 text-xs font-bold text-text-base outline-none"
      />
    </label>
  )
}

/**
 * Os três seletores do contexto de trabalho (empresa, sala, período).
 * - `layout="inline"` (padrão): usado na Navbar em desktop (`xl+`).
 * - `layout="stacked"`: usado no rodapé da Sidebar em mobile e tablet (`< xl`),
 *   com seletores empilhados em largura total para nunca quebrar a Navbar.
 */
export function ContextBar({ layout = 'inline' }: { layout?: 'inline' | 'stacked' }) {
  if (layout === 'stacked') {
    return (
      <div className="flex flex-col gap-2 [&_button]:w-full [&_button]:justify-between [&_button]:bg-surface [&_label]:w-full [&_label]:justify-between [&_label]:bg-surface [&_input]:flex-1">
        <CompanySelector />
        <UnitSelector />
        <PeriodSelector />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <CompanySelector />
      <UnitSelector />
      <PeriodSelector />
    </div>
  )
}
