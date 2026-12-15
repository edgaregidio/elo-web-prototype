import type { OptionNames } from '../sync-config-labels'
import { useQueryClient } from '@tanstack/react-query'
import { rememberOptionName } from '../hooks/use-option-names'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'
import { IdEntry, OptionChips, OptionPicker } from './OptionSelection'

const ENTRY_LABEL: Record<Exclude<SyncConfigOptionDimension, 'gift-types'>, string> = {
  tenants: 'empresa',
  units: 'unidade',
  partners: 'parceiro',
}

/**
 * Uma dimensão do filtro em lista (empresas, unidades, parceiros). O vazio
 * é dito por extenso — "todas entram" —, porque é o oposto do que uma lista
 * vazia sugere à primeira vista, e confundir os dois é estreitar produção
 * sem querer.
 */
export function SyncDimensionField({
  dimension,
  title,
  description,
  allLabel,
  placeholder,
  ids,
  names,
  onAdd,
  onRemove,
  disabled = false,
}: {
  dimension: Exclude<SyncConfigOptionDimension, 'gift-types'>
  title: string
  description: string
  /** O que significa a lista vazia, ex.: "Todas as empresas sincronizam". */
  allLabel: string
  placeholder: string
  ids: readonly string[]
  /** Nomes dos ids — resolvidos pela página, que os compartilha entre as seções. */
  names: OptionNames
  onAdd: (id: string) => void
  onRemove: (id: string) => void
  disabled?: boolean
}) {
  const queryClient = useQueryClient()

  function handlePick(item: SyncConfigOption) {
    rememberOptionName(queryClient, dimension, item)
    onAdd(item.tseId)
  }

  return (
    <section
      aria-labelledby={`sync-config-${dimension}-title`}
      className="rounded-3xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div>
        <h2
          id={`sync-config-${dimension}-title`}
          className="text-lg font-semibold uppercase tracking-tighter text-text-base"
        >
          {title}
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">{description}</p>
      </div>

      {ids.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm font-bold text-text-muted">
          {allLabel}
        </p>
      ) : (
        <OptionChips ids={ids} names={names} onRemove={onRemove} disabled={disabled} />
      )}

      <OptionPicker
        dimension={dimension}
        exclude={ids}
        onPick={handlePick}
        placeholder={placeholder}
        disabled={disabled}
      />
      <IdEntry label={ENTRY_LABEL[dimension]} exclude={ids} onAdd={onAdd} disabled={disabled} />
    </section>
  )
}
