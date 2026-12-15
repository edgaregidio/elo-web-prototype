import {
  Combobox as HuiCombobox,
  ComboboxButton,
  ComboboxInput,
  ComboboxOption as HuiComboboxOption,
  ComboboxOptions,
} from '@headlessui/react'
import { ChevronDown, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchableOptions } from '../../hooks/use-searchable-options'
import type { PageResult } from '../../types/pagination.types'

// Mora em `constants/` para a camada de API usá-lo sem depender deste componente.
export { PICKER_PAGE_SIZE } from '../../constants/pagination'

/**
 * Acima disso, o modo estático liga a busca sozinho. Abaixo, digitar sobre uma
 * lista que cabe inteira na tela só atrapalha.
 */
const SEARCHABLE_THRESHOLD = 8

export interface ComboboxOption {
  value: string
  label: string
  /** Texto secundário à direita — tipo, cidade, categoria. */
  hint?: string
  /** Visível mas não escolhível — o `hint` explica por quê. */
  disabled?: boolean
}

export interface ComboboxBaseProps {
  id?: string
  /** Sempre o ID, nunca o objeto: é o que formulários e a URL dos filtros guardam. */
  value: string | null
  onChange: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  hasError?: boolean
  /** Filtro é limpável; campo obrigatório de formulário não é. */
  clearable?: boolean
  /** `md` para formulário (h-12), `sm` para filtro e rodapé de tabela (h-11). */
  size?: 'md' | 'sm'
  emptyMessage?: string
}

export interface ComboboxStaticProps extends ComboboxBaseProps {
  options: ComboboxOption[]
  /** Padrão: liga sozinho acima de `SEARCHABLE_THRESHOLD` opções. */
  searchable?: boolean
}

const SIZE_CLASS = { md: 'h-12', sm: 'h-11' } as const

/**
 * A mesma pintura dos `<input>`/`<select>` nativos que este componente
 * substitui, e — o ponto todo — **altura fixa em TODO estado**. O
 * `SearchableSelect` que veio antes trocava entre input solto com painel de
 * 200px sempre aberto, parágrafo "Carregando..." e caixa com "Trocar", e o
 * layout saltava a cada troca; dentro do grid de filtros isso desalinhava as
 * células vizinhas.
 *
 * `pr-16` reserva espaço para os DOIS botões possíveis (limpar + abrir). Sem
 * `clearable`, só o chevron existe — reservar o mesmo espaço cortava o texto
 * em caixas estreitas como o seletor de itens-por-página (`w-24`, PaginationControl):
 * sobravam 16px de área útil para um número de dois dígitos.
 */
function inputClass(size: 'md' | 'sm', hasError: boolean, clearable: boolean): string {
  return [
    SIZE_CLASS[size],
    `w-full rounded-xl border bg-input pl-4 ${clearable ? 'pr-16' : 'pr-9'} text-sm text-text-base`,
    'outline-none transition-all disabled:opacity-45',
    hasError ? 'border-red-300 focus:border-red-400' : 'border-border focus:border-primary',
  ].join(' ')
}

const OPTIONS_CLASS = [
  'z-50 w-(--input-width) max-h-60 overflow-y-auto rounded-xl',
  'border border-border bg-card shadow-lg empty:invisible',
].join(' ')

/**
 * A marcação compartilhada pelos dois modos. Recebe as opções já normalizadas
 * e o estado da busca, para não saber de onde os dados vieram.
 */
export function ComboboxView({
  id,
  options,
  selected,
  onSelect,
  onClear,
  onQueryChange,
  searchable,
  placeholder,
  disabled,
  hasError,
  clearable,
  size,
  statusMessage,
  footer,
  onOpenChange,
}: {
  id?: string
  options: ComboboxOption[]
  selected: ComboboxOption | null
  onSelect: (option: ComboboxOption | null) => void
  onClear: () => void
  onQueryChange: (value: string) => void
  searchable: boolean
  placeholder: string
  disabled: boolean
  hasError: boolean
  clearable: boolean
  size: 'md' | 'sm'
  /** Substitui a lista quando presente — "Buscando...", "Nenhum resultado". */
  statusMessage: string | null
  footer?: string | null
  /** Avisa o modo assíncrono para só então consultar. */
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <HuiCombobox
      value={selected}
      onChange={onSelect}
      onClose={() => onQueryChange('')}
      disabled={disabled}
      immediate
    >
      {({ open }) => (
        <>
          <OpenReporter open={open} onOpenChange={onOpenChange} />
          <div className="relative">
            <ComboboxInput
              id={id}
              className={inputClass(size, hasError, clearable)}
              placeholder={placeholder}
              autoComplete="off"
              displayValue={(option: ComboboxOption | null) => option?.label ?? ''}
              onChange={(event) => onQueryChange(event.target.value)}
              readOnly={!searchable}
            />
            <div className="absolute inset-y-0 right-2 flex items-center gap-1">
              {clearable && selected !== null && (
                <button
                  type="button"
                  aria-label="Limpar seleção"
                  disabled={disabled}
                  onClick={onClear}
                  className="p-1 text-text-muted hover:text-text-base cursor-pointer disabled:opacity-45"
                >
                  <X size={14} />
                </button>
              )}
              <ComboboxButton
                aria-label="Abrir lista"
                className="p-1 text-text-muted cursor-pointer"
              >
                <ChevronDown size={16} />
              </ComboboxButton>
            </div>
          </div>

          <ComboboxOptions anchor="bottom start" className={OPTIONS_CLASS}>
            {/*
          An ARRAY and never a fragment: `ComboboxOptions` forwards a ref to its
          child, and `React.Fragment` accepts only `key` and `children` — the
          mismatch prints "Invalid prop `ref` supplied to `React.Fragment`" on
          stderr and leaves the list unrendered while the test that noticed
          fails somewhere else entirely.
        */}
            {statusMessage !== null
              ? [
                  <p key="status" className="p-3 text-xs font-semibold text-text-muted">
                    {statusMessage}
                  </p>,
                ]
              : [
                  ...options.map((option) => (
                    <HuiComboboxOption
                      key={option.value}
                      value={option}
                      disabled={option.disabled}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer data-focus:bg-primary/5 data-disabled:cursor-not-allowed data-disabled:opacity-45"
                    >
                      <span className="text-sm font-bold text-text-base">{option.label}</span>
                      {option.hint && (
                        <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                          {option.hint}
                        </span>
                      )}
                    </HuiComboboxOption>
                  )),
                  footer ? (
                    <p key="footer" className="p-2 text-[11px] font-semibold text-text-muted">
                      {footer}
                    </p>
                  ) : null,
                ]}
          </ComboboxOptions>
        </>
      )}
    </HuiCombobox>
  )
}

/**
 * Reporta o estado de abertura para fora do render-prop.
 *
 * Um componente e não um `useEffect` no corpo do render-prop, porque o corpo
 * de um render-prop não é um componente e não pode chamar hooks.
 */
function OpenReporter({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange?: (open: boolean) => void
}) {
  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])
  return null
}

interface ComboboxAsyncBaseProps<T> extends ComboboxBaseProps {
  /** Identifica as query keys deste picker (ex.: 'establishments'). */
  namespace: string
  fetchOptions: (search: string) => Promise<PageResult<T>>
  getId: (item: T) => string
  getLabel: (item: T) => string
  getHint?: (item: T) => string | undefined
  /**
   * Além do id em `onChange`, entrega o item inteiro assim que ele é escolhido
   * — para quem precisa dele sem outro round-trip.
   */
  onSelectItem?: (item: T) => void
  /**
   * Esconde itens da lista NA EXIBIÇÃO (ex.: os já escolhidos num picker que
   * acrescenta). Filtrar na busca contaminaria o cache, que é por termo
   * buscado: um item removido do filtro continuaria escondido.
   */
  filterOption?: (item: T) => boolean
}

/**
 * Com valor guardado, `fetchById` é obrigatório: é ele que resolve o rótulo
 * do item escolhido. Só um picker que ACRESCENTA (valor sempre `null`) pode
 * dispensá-lo — e o tipo não deixa dispensar em nenhum outro caso.
 */
export type ComboboxAsyncProps<T> = ComboboxAsyncBaseProps<T> &
  ({ fetchById: (id: string) => Promise<T> } | { value: null; fetchById?: undefined })

export type ComboboxProps<T> = ComboboxStaticProps | ComboboxAsyncProps<T>

/**
 * O picker do sistema. Uma união discriminada por `options` versus
 * `fetchOptions`, para que todo call site escreva `<Combobox>` — a distinção
 * entre vocabulário fechado e lista servida pela API é do componente, não de
 * quem o usa.
 */
export function Combobox<T>(props: ComboboxProps<T>) {
  return 'options' in props ? <StaticCombobox {...props} /> : <AsyncCombobox<T> {...props} />
}

/** Lista servida pela API, com busca no servidor. */
function AsyncCombobox<T>({
  id,
  value,
  onChange,
  onSelectItem,
  filterOption,
  namespace,
  fetchOptions,
  fetchById,
  getId,
  getLabel,
  getHint,
  placeholder = 'Buscar...',
  disabled = false,
  hasError = false,
  clearable = true,
  size = 'md',
  emptyMessage = 'Nenhum resultado encontrado.',
}: ComboboxAsyncProps<T>) {
  const [isOpen, setIsOpen] = useState(false)

  const {
    setSearch,
    results,
    total,
    isSearching,
    isResultsError,
    selectedItem,
    isResolvingSelected,
    isSelectedError,
    select,
    clear,
  } = useSearchableOptions<T>({
    namespace,
    value,
    onChange,
    fetchOptions,
    fetchById,
    getId,
    enabled: isOpen,
  })

  const toOption = (item: T): ComboboxOption => ({
    value: getId(item),
    label: getLabel(item),
    hint: getHint?.(item),
  })

  const visibleResults = useMemo(
    () => (filterOption ? results.filter(filterOption) : results),
    [results, filterOption],
  )

  const options = useMemo(
    () => visibleResults.map(toOption),
    // `toOption` é recriado a cada render de propósito: fechar sobre getLabel
    // em um useCallback só moveria a mesma dependência de lugar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleResults, getId, getLabel, getHint],
  )

  const byId = useMemo(() => {
    const map = new Map<string, T>()
    for (const item of results) map.set(getId(item), item)
    return map
  }, [results, getId])

  if (value && isSelectedError) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-500/5 px-4 py-3">
        <p className="text-xs font-semibold text-red-500">
          Registro não encontrado (ID: {value.slice(0, 8)}).
        </p>
        <button
          type="button"
          aria-label="Limpar seleção"
          onClick={clear}
          disabled={disabled}
          className="text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-45"
        >
          Trocar
        </button>
      </div>
    )
  }

  // Falha de busca SEM nada para mostrar é dita como falha ("nenhum
  // resultado" faria concluir que o item não existe). Com resultados ainda em
  // cache (uma recarga em segundo plano que falhou), eles continuam na lista.
  // Itens escondidos pelo `filterOption` não contam como resultado a mostrar
  // — nem no "Mostrando X de Y", nem para concluir que não há mais nada.
  // (Só se sabe dos escondidos DESTA página, então com filtro ativo o rodapé
  // não afirma números.)
  const hiddenCount = results.length - visibleResults.length
  const hasMoreOnServer = total > results.length
  const statusMessage = isSearching
    ? 'Buscando...'
    : options.length > 0
      ? null
      : // Escondidos primeiro: há resultados (em cache, mesmo que a recarga
        // em segundo plano tenha falhado), só que todos já escolhidos.
        hiddenCount > 0
        ? hasMoreOnServer
          ? 'Os primeiros resultados já foram escolhidos. Digite para refinar a busca.'
          : 'Todas as opções encontradas já foram escolhidas.'
        : isResultsError
          ? 'Não foi possível buscar as opções. Tente de novo.'
          : emptyMessage

  return (
    <ComboboxView
      id={id}
      options={options}
      selected={selectedItem ? toOption(selectedItem) : null}
      onSelect={(option) => {
        if (!option) {
          clear()
          return
        }
        const item = byId.get(option.value)
        if (!item) return
        select(item)
        onSelectItem?.(item)
      }}
      onClear={clear}
      onQueryChange={setSearch}
      onOpenChange={setIsOpen}
      searchable
      // Enquanto o id é resolvido o campo FICA no lugar, apenas desabilitado —
      // trocá-lo por um parágrafo é o salto de layout que motivou este trabalho.
      placeholder={isResolvingSelected ? 'Carregando...' : placeholder}
      disabled={disabled || isResolvingSelected}
      hasError={hasError}
      clearable={clearable}
      size={size}
      statusMessage={statusMessage}
      footer={
        isSearching || options.length === 0 || !hasMoreOnServer
          ? null
          : hiddenCount > 0
            ? 'Há mais resultados. Digite para refinar a busca.'
            : `Mostrando ${options.length} de ${total}. Digite para refinar a busca.`
      }
    />
  )
}

/** Vocabulário fechado: as opções já estão em memória e o filtro é local. */
function StaticCombobox({
  id,
  value,
  onChange,
  options,
  searchable,
  placeholder = 'Selecione...',
  disabled = false,
  hasError = false,
  clearable = true,
  size = 'md',
  emptyMessage = 'Nenhum resultado encontrado.',
}: ComboboxStaticProps) {
  const [query, setQuery] = useState('')
  const isSearchable = searchable ?? options.length > SEARCHABLE_THRESHOLD

  const selected = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  )

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!isSearchable || term === '') return options
    return options.filter((option) => option.label.toLowerCase().includes(term))
  }, [options, query, isSearchable])

  return (
    <ComboboxView
      id={id}
      options={visible}
      selected={selected}
      onSelect={(option) => onChange(option?.value ?? null)}
      onClear={() => {
        setQuery('')
        onChange(null)
      }}
      onQueryChange={setQuery}
      searchable={isSearchable}
      placeholder={placeholder}
      disabled={disabled}
      hasError={hasError}
      clearable={clearable}
      size={size}
      statusMessage={visible.length === 0 ? emptyMessage : null}
    />
  )
}
