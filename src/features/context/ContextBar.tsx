import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react'
import { Building2, Calendar, ChevronDown, Store } from 'lucide-react'
import { currentPeriod } from './current-period'
import { useWorkContext } from './use-work-context'

const TRIGGER_CLASS =
  'inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/50 px-3 py-2 ' +
  'text-xs font-bold text-text-base outline-none transition-colors hover:border-primary/40 ' +
  'cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border'

/**
 * O aviso desabilitado "Filtro de sala em breve" não filtra nada até a
 * PP-105; abaixo de sm ele some para o cabeçalho caber em 360 px. `hidden` e
 * `sm:inline-flex` sem o `inline-flex` base, que no Tailwind v4 venceria o
 * `hidden`.
 */
const UNIT_PLACEHOLDER_CLASS = TRIGGER_CLASS.replace(/^inline-flex /, 'hidden sm:inline-flex ')

/**
 * Empresa (seletor) e período: padding menor abaixo de sm, para caberem ao
 * lado da busca a 360 px. Troca o `px-3` em vez de somar outra classe de
 * padding, que no Tailwind v4 disputaria a ordem com ela.
 */
const COMPACT_TRIGGER_CLASS = TRIGGER_CLASS.replace(' px-3 ', ' px-2 sm:px-3 ')

const OPTIONS_CLASS =
  'z-50 mt-1 max-h-60 w-max min-w-[12rem] overflow-y-auto rounded-xl border border-border ' +
  'bg-card p-1 shadow-lg outline-none'

const OPTION_CLASS =
  'cursor-pointer select-none rounded-lg px-3 py-2 text-xs font-bold text-text-base data-focus:bg-primary/10 data-selected:text-primary'

/** Todas as empresas do catálogo (`all-allowed`): representada como `id: null`. */
const ALL_COMPANIES_OPTION = { id: null as string | null, name: 'Todas as empresas' }

function CompanySelector() {
  const { mode, companies, companyId, setCompanyId } = useWorkContext()

  // Estabelecimento: não há empresa para escolher nem para nomear (o
  // contexto não carrega o nome do estabelecimento).
  if (mode === 'establishment') return null

  // Um vínculo só: nada a escolher, mas o usuário ainda precisa ver em qual
  // empresa está trabalhando.
  if (mode === 'fixed') {
    const name = companies[0]?.name
    if (!name) return null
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

  const options = mode === 'all-allowed' ? [ALL_COMPANIES_OPTION, ...companies] : companies
  const selected = options.find((option) => option.id === companyId)

  return (
    <Listbox value={companyId} onChange={setCompanyId}>
      {/* `min-w-0 max-w-full` até o texto: no celular o nome trunca numa linha
          dentro do slot do contexto, em vez de passar por cima da busca. */}
      <div className="relative min-w-0 max-w-full">
        <ListboxButton aria-label="Empresa" className={`${COMPACT_TRIGGER_CLASS} max-w-full`}>
          <Building2 size={14} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 max-w-[10rem] truncate">{selected?.name ?? 'Empresa'}</span>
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

function PeriodSelector() {
  const { period, setPeriod, supports } = useWorkContext()

  // Sem tela que saiba usar período: some, para não parecer que filtra.
  if (!supports.period) return null

  // Sem `?periodo=` numa tela que ainda assim mostra um mês certo
  // (Relatórios): o campo mostra esse mês, só para exibição — não escreve
  // nada na URL até o usuário de fato escolher um período.
  const displayValue = period ?? (supports.periodDefaultsToCurrentMonth ? currentPeriod() : '')

  return (
    // Abaixo de sm o campo fica mais compacto (sem o ícone, padding menor) para
    // caber ao lado da busca a 360 px; o próprio seletor de mês já mostra o
    // ícone de calendário do navegador.
    <label className={`${COMPACT_TRIGGER_CLASS} max-w-full cursor-text`}>
      <Calendar size={14} aria-hidden="true" className="hidden shrink-0 sm:block" />
      <span className="sr-only">Período</span>
      <input
        type="month"
        aria-label="Período"
        value={displayValue}
        onChange={(event) => setPeriod(event.target.value || null)}
        className="w-[7.5rem] cursor-pointer border-none bg-transparent p-0 text-xs font-bold text-text-base outline-none"
      />
    </label>
  )
}

/**
 * Os três seletores do contexto de trabalho (empresa, sala, período) no
 * slot reservado do `Navbar`. `flex-wrap` deixa os seletores que não cabem
 * numa linha caírem para a seguinte — mas o cabeçalho tem altura fixa (h-20),
 * então só cabem DUAS linhas (medido a 360 px: empresa + período ocupam
 * ~76 px de 80). Com os três seletores empilhados o conteúdo vazava do
 * cabeçalho; por isso, abaixo de sm, o aviso desabilitado de sala some, a
 * empresa trunca numa linha e os gatilhos ficam mais compactos. Um seletor a
 * mais no celular precisa de outro desenho (ex.: botão compacto com painel).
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
