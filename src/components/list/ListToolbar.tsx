import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import type { ListState } from '../../hooks/use-list-state'
import type { PageResult } from '../../types/pagination.types'
import { Combobox, type ComboboxOption } from '../common/Combobox'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'

/**
 * Um `select` só, com `options` OU o par `fetchOptions`/`fetchById` — nunca os
 * dois. A distinção entre vocabulário fechado e lista servida pela API é do
 * `Combobox`, não de quem declara o filtro, então `async-select` deixou de
 * existir como variante.
 */
export type AdvancedField =
  | {
      type: 'select'
      name: string
      label: string
      options?: ComboboxOption[]
      searchPlaceholder?: string
      fetchOptions?: (search: string) => Promise<PageResult<ComboboxOption>>
      fetchById?: (value: string) => Promise<ComboboxOption>
      requires?: PermissionRequirement
    }
  | { type: 'month'; name: string; label: string; requires?: PermissionRequirement }
  | { type: 'date'; name: string; label: string; requires?: PermissionRequirement }
  | {
      type: 'text'
      name: string
      label: string
      placeholder?: string
      /** Mensagem de erro para um valor que não pode ir à API; `null` quando vale. */
      validate?: (value: string) => string | null
      requires?: PermissionRequirement
    }

export interface ListToolbarProps {
  list: ListState
  searchPlaceholder: string
  /** Rendered inline to the right of the search (status tab groups etc.). */
  quickFilters?: React.ReactNode
  /** Declaring any field renders the "Filtros" button + collapsible panel + chips. */
  advancedFields?: AdvancedField[]
  /**
   * Filtros que restringem a lista mas não moram no `useListState` — o
   * `?periodo=` do cabeçalho de contexto (PP-98). Contam em "Filtros · N",
   * viram chip e saem no "Limpar", para a lista nunca estar filtrada com a
   * barra dizendo que não há filtro nenhum (review do #86).
   */
  externalFilters?: ExternalFilter[]
  /** Lista cuja API não tem busca textual: sem a caixa de busca (que não faria nada). */
  hideSearch?: boolean
}

export interface ExternalFilter {
  key: string
  label: string
  value: string
  clear: () => void
}

const inputClass =
  'h-11 w-full rounded-xl border border-border bg-input px-3 text-sm text-text-base outline-none focus:border-primary transition-all'

export function ListToolbar({
  list,
  searchPlaceholder,
  quickFilters,
  advancedFields = [],
  externalFilters = [],
  hideSearch = false,
}: ListToolbarProps) {
  const { can, isPermissionsCatalogLoading } = usePermission()
  const visibleAdvancedFields = advancedFields.filter(
    (field) => !field.requires || can(field.requires),
  )

  // Um filtro escondido por permissão não pode continuar aplicado (ex.: vindo
  // de uma URL compartilhada): o usuário não o vê nem consegue removê-lo.
  const hiddenActiveFilters = isPermissionsCatalogLoading
    ? ''
    : advancedFields
        .filter((field) => field.requires && !can(field.requires) && list.filters[field.name])
        .map((field) => field.name)
        .join(',')
  const { setFilter } = list
  useEffect(() => {
    if (!hiddenActiveFilters) return
    for (const name of hiddenActiveFilters.split(',')) setFilter(name, null)
  }, [hiddenActiveFilters, setFilter])
  const [panelOpen, setPanelOpen] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const openPanel = () => {
    setDraft(
      Object.fromEntries(visibleAdvancedFields.map((f) => [f.name, list.filters[f.name] ?? ''])),
    )
    setFieldErrors({})
    setPanelOpen(true)
  }

  const apply = () => {
    // Um valor inválido fica no painel com o erro no campo: nada é escrito na
    // URL, então a lista não consulta com ele.
    const errors: Record<string, string> = {}
    for (const field of visibleAdvancedFields) {
      const value = draft[field.name]?.trim()
      if (field.type === 'text' && field.validate && value) {
        const message = field.validate(value)
        if (message) errors[field.name] = message
      }
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return
    for (const field of visibleAdvancedFields) {
      // Texto vai aparado: espaços sozinhos não viram filtro ativo (chip, contagem e URL).
      const value = field.type === 'text' ? draft[field.name]?.trim() : draft[field.name]
      list.setFilter(field.name, value || null)
    }
    setPanelOpen(false)
  }

  const chipLabel = (field: AdvancedField, value: string): React.ReactNode => {
    if (field.type !== 'select') return value
    if (field.options) return field.options.find((o) => o.value === value)?.label ?? value
    return <AsyncChipValue field={field} value={value} />
  }

  const activeChips = visibleAdvancedFields.filter((f) => list.filters[f.name])
  const filterCount = list.activeFilterCount + externalFilters.length

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col lg:flex-row gap-4">
        {!hideSearch && (
          <div className="relative group flex-1">
            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
              size={20}
            />
            <input
              type="text"
              value={list.searchInput}
              onChange={(e) => list.setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-10 outline-none focus:border-primary text-sm text-text-base"
            />
            {list.searchInput && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => list.setSearch('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-base cursor-pointer"
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}

        {quickFilters}

        {visibleAdvancedFields.length > 0 && (
          <button
            type="button"
            aria-expanded={panelOpen}
            aria-controls="list-toolbar-advanced-panel"
            onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
            className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
              filterCount > 0
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-card/50 text-text-muted hover:text-text-base'
            }`}
          >
            <SlidersHorizontal size={16} />
            {filterCount > 0 ? `Filtros · ${filterCount}` : 'Filtros'}
          </button>
        )}
      </div>

      {panelOpen && (
        <div
          id="list-toolbar-advanced-panel"
          className="rounded-2xl border border-border bg-card/50 p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 animate-in fade-in slide-in-from-top-2 duration-200"
        >
          {visibleAdvancedFields.map((field) => (
            <div key={field.name}>
              <label
                htmlFor={`filter-${field.name}`}
                className="block text-[11px] font-semibold text-text-muted mb-1 uppercase tracking-wider"
              >
                {field.label}
              </label>
              {field.type === 'select' ? (
                field.options ? (
                  <Combobox
                    id={`filter-${field.name}`}
                    size="sm"
                    value={draft[field.name] || null}
                    onChange={(value) => setDraft((d) => ({ ...d, [field.name]: value ?? '' }))}
                    options={field.options}
                    placeholder="Todos"
                  />
                ) : (
                  <Combobox<ComboboxOption>
                    id={`filter-${field.name}`}
                    size="sm"
                    namespace={`filter-${field.name}`}
                    value={draft[field.name] || null}
                    onChange={(value) => setDraft((d) => ({ ...d, [field.name]: value ?? '' }))}
                    fetchOptions={(search) =>
                      field.fetchOptions!(search) as Promise<PageResult<ComboboxOption>>
                    }
                    fetchById={field.fetchById!}
                    getId={(o) => o.value}
                    getLabel={(o) => o.label}
                    placeholder={
                      field.searchPlaceholder ?? `Buscar ${field.label.toLowerCase()}...`
                    }
                  />
                )
              ) : (
                <>
                  <input
                    id={`filter-${field.name}`}
                    type={field.type}
                    value={draft[field.name] ?? ''}
                    placeholder={field.type === 'text' ? field.placeholder : undefined}
                    aria-invalid={fieldErrors[field.name] ? true : undefined}
                    aria-describedby={
                      fieldErrors[field.name] ? `filter-${field.name}-error` : undefined
                    }
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, [field.name]: e.target.value }))
                      // Editar o campo tira o erro dele; o próximo Aplicar revalida.
                      if (fieldErrors[field.name]) {
                        setFieldErrors(({ [field.name]: _removed, ...rest }) => rest)
                      }
                    }}
                    className={inputClass}
                  />
                  {fieldErrors[field.name] && (
                    <p
                      id={`filter-${field.name}-error`}
                      role="alert"
                      className="mt-1 text-xs font-semibold text-red-600"
                    >
                      {fieldErrors[field.name]}
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                list.clearAdvancedFilters()
                for (const filter of externalFilters) filter.clear()
                setPanelOpen(false)
              }}
              className="px-5 py-2.5 rounded-xl border border-border text-sm font-medium text-text-muted hover:bg-input transition-colors cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={apply}
              className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}

      {activeChips.length + externalFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {externalFilters.map((filter) => (
            <span
              key={filter.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary"
            >
              {filter.label}: {filter.value}
              <button
                type="button"
                aria-label={`Remover filtro ${filter.label}`}
                onClick={filter.clear}
                className="cursor-pointer hover:opacity-70"
              >
                <X size={12} />
              </button>
            </span>
          ))}
          {activeChips.map((field) => (
            <span
              key={field.name}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary"
            >
              {field.label}: {chipLabel(field, list.filters[field.name])}
              <button
                type="button"
                aria-label={`Remover filtro ${field.label}`}
                onClick={() => list.setFilter(field.name, null)}
                className="cursor-pointer hover:opacity-70"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Chips guardam só o `value` (id) na URL. Resolve o label sob demanda —
 * em vez de manter a lista inteira pré-carregada, como o campo 'select' fazia.
 */
function AsyncChipValue({
  field,
  value,
}: {
  field: Extract<AdvancedField, { type: 'select' }>
  value: string
}) {
  const { data } = useQuery({
    queryKey: ['list-toolbar-chip', field.name, value],
    queryFn: () => field.fetchById!(value),
    staleTime: Infinity,
  })
  return <>{data?.label ?? value}</>
}
