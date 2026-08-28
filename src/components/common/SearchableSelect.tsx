import { useSearchableOptions } from '../../hooks/use-searchable-options'
import type { PageResult } from '../../types/pagination.types'

export interface SearchableSelectProps<T> {
  id?: string
  value: string | null
  onChange: (value: string | null) => void
  /**
   * Além de `onChange(id)`, entrega o item inteiro assim que ele é escolhido
   * — para quem precisa dele sem outro round-trip (ex.: mensagens de sucesso/erro).
   */
  onSelectItem?: (item: T) => void
  fetchOptions: (search: string) => Promise<PageResult<T>>
  fetchById: (id: string) => Promise<T>
  getId: (item: T) => string
  getLabel: (item: T) => string
  getSecondaryLabel?: (item: T) => string | undefined
  namespace: string
  searchPlaceholder?: string
  emptyMessage?: string
  disabled?: boolean
  hasError?: boolean
}

const baseInputClass =
  'h-12 w-full rounded-xl border bg-input px-4 text-sm text-text-base outline-none transition-all disabled:opacity-50'

export function SearchableSelect<T>({
  id,
  value,
  onChange,
  onSelectItem,
  fetchOptions,
  fetchById,
  getId,
  getLabel,
  getSecondaryLabel,
  namespace,
  searchPlaceholder = 'Buscar...',
  emptyMessage = 'Nenhum resultado encontrado.',
  disabled = false,
  hasError = false,
}: SearchableSelectProps<T>) {
  const {
    search,
    setSearch,
    results,
    total,
    isLoadingResults,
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
    // Sempre ligado, que era o padrão antigo do hook. Este componente sai na
    // migração para o Combobox; não vale ensiná-lo a abrir e fechar.
    enabled: true,
  })

  function handleSelect(item: T) {
    select(item)
    onSelectItem?.(item)
  }

  if (isResolvingSelected) {
    return <p className="text-xs font-semibold text-text-muted">Carregando...</p>
  }

  if (value && isSelectedError) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-500/5 px-4 py-3">
        <p className="text-xs font-semibold text-red-500">
          Registro não encontrado (ID: {value.slice(0, 8)}).
        </p>
        <button
          type="button"
          onClick={clear}
          disabled={disabled}
          className="text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
        >
          Trocar
        </button>
      </div>
    )
  }

  if (selectedItem) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-border bg-input px-4 py-3">
        <div>
          <p className="text-sm font-bold text-text-base">{getLabel(selectedItem)}</p>
          {getSecondaryLabel?.(selectedItem) && (
            <p className="text-xs font-semibold text-text-muted">
              {getSecondaryLabel(selectedItem)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={clear}
          disabled={disabled}
          className="text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
        >
          Trocar
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <input
        id={id}
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={searchPlaceholder}
        disabled={disabled}
        className={`${baseInputClass} ${
          hasError ? 'border-red-300 focus:border-red-400' : 'border-border focus:border-primary'
        }`}
      />
      <div className="max-h-48 overflow-y-auto rounded-xl border border-border/60 divide-y divide-border/60">
        {isLoadingResults && (
          <p className="p-3 text-xs font-semibold text-text-muted">Buscando...</p>
        )}
        {!isLoadingResults && results.length === 0 && (
          <p className="p-3 text-xs font-semibold text-text-muted">{emptyMessage}</p>
        )}
        {results.map((item) => (
          <button
            key={getId(item)}
            type="button"
            onClick={() => handleSelect(item)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-primary/5 transition-colors cursor-pointer"
          >
            <span className="text-sm font-bold text-text-base">{getLabel(item)}</span>
            {getSecondaryLabel?.(item) && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                {getSecondaryLabel(item)}
              </span>
            )}
          </button>
        ))}
        {!isLoadingResults && total > results.length && (
          <p className="p-2 text-[11px] font-semibold text-text-muted">
            Mostrando {results.length} de {total}. Digite para refinar a busca.
          </p>
        )}
      </div>
    </div>
  )
}
