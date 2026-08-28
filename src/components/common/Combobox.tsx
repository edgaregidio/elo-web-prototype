import {
  Combobox as HuiCombobox,
  ComboboxButton,
  ComboboxInput,
  ComboboxOption as HuiComboboxOption,
  ComboboxOptions,
} from '@headlessui/react'
import { ChevronDown, X } from 'lucide-react'
import { useMemo, useState } from 'react'

/** Tamanho de página de todo picker que busca no servidor. */
export const PICKER_PAGE_SIZE = 20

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
 */
function inputClass(size: 'md' | 'sm', hasError: boolean): string {
  return [
    SIZE_CLASS[size],
    'w-full rounded-xl border bg-input pl-4 pr-16 text-sm text-text-base',
    'outline-none transition-all disabled:opacity-50',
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
  query,
  onQueryChange,
  searchable,
  placeholder,
  disabled,
  hasError,
  clearable,
  size,
  statusMessage,
  footer,
}: {
  id?: string
  options: ComboboxOption[]
  selected: ComboboxOption | null
  onSelect: (option: ComboboxOption | null) => void
  onClear: () => void
  query: string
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
}) {
  return (
    <HuiCombobox
      value={selected}
      onChange={onSelect}
      onClose={() => onQueryChange('')}
      disabled={disabled}
      immediate
    >
      <div className="relative">
        <ComboboxInput
          id={id}
          className={inputClass(size, hasError)}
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
              className="p-1 text-text-muted hover:text-text-base cursor-pointer disabled:opacity-50"
            >
              <X size={14} />
            </button>
          )}
          <ComboboxButton aria-label="Abrir lista" className="p-1 text-text-muted cursor-pointer">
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
                  className="flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer data-focus:bg-primary/5"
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
    </HuiCombobox>
  )
}

/** Vocabulário fechado: as opções já estão em memória e o filtro é local. */
export function Combobox({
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
      query={query}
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
