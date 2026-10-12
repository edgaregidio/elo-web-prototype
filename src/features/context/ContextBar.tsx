import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react'
import { Building2, Calendar, ChevronDown, Store } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { currentPeriod, isValidPeriod } from './current-period'
import { useWorkContext } from './use-work-context'

const TRIGGER_CLASS =
  'inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/50 px-3 py-2 ' +
  'text-xs font-bold text-text-base outline-none transition-colors hover:border-primary/40 ' +
  'cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border'

const OPTIONS_CLASS =
  'z-50 mt-1 max-h-60 w-max min-w-[12rem] overflow-y-auto rounded-xl border border-border ' +
  'bg-card p-1 shadow-lg outline-none'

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
    return (
      <button
        type="button"
        disabled
        aria-label="Empresa"
        title="Filtro de empresa em breve"
        className={TRIGGER_CLASS}
      >
        <Building2 size={14} aria-hidden="true" className="shrink-0" />
        <span className="max-w-[10rem] truncate">{selected?.name ?? 'Empresa'}</span>
      </button>
    )
  }

  return (
    <Listbox value={companyId} onChange={setCompanyId}>
      <div className="relative">
        <ListboxButton aria-label="Empresa" className={TRIGGER_CLASS}>
          <Building2 size={14} aria-hidden="true" className="shrink-0" />
          <span className="max-w-[10rem] truncate">{selected?.name ?? 'Empresa'}</span>
          <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
        </ListboxButton>
        <ListboxOptions anchor="bottom start" className={OPTIONS_CLASS}>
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
      <button type="button" disabled title="Filtro de sala em breve" className={TRIGGER_CLASS}>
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
        <ListboxOptions anchor="bottom start" className={OPTIONS_CLASS}>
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

  return (
    <label className={`${TRIGGER_CLASS} cursor-text`}>
      <Calendar size={14} aria-hidden="true" className="shrink-0" />
      <span className="sr-only">Período</span>
      <input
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
 * Os três seletores do contexto de trabalho (empresa, sala, período) no
 * slot reservado do `Navbar`. `flex-wrap` é a resposta a telas estreitas:
 * em vez de um botão compacto com painel próprio, os seletores que não
 * cabem numa linha caem para a seguinte, sem quebrar a altura do cabeçalho.
 */
export function ContextBar() {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <CompanySelector />
      <UnitSelector />
      <PeriodSelector />
    </div>
  )
}
