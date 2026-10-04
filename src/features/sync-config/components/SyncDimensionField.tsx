import { useState } from 'react'
import { useOptionNames } from '../hooks/use-option-names'
import { mergeNames } from '../sync-config-labels'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'
import { OptionChips, OptionPicker } from './OptionSelection'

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
  onAdd: (id: string) => void
  onRemove: (id: string) => void
  disabled?: boolean
}) {
  const fetched = useOptionNames(dimension, ids)
  const [learned, setLearned] = useState<ReadonlyMap<string, string>>(() => new Map())
  const names = mergeNames(fetched, learned)

  function handlePick(item: SyncConfigOption) {
    setLearned((prev) => mergeNames(prev, new Map([[item.id, item.name]])))
    onAdd(item.id)
  }

  return (
    <section
      aria-labelledby={`sync-config-${dimension}-title`}
      className="rounded-3xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div>
        <h2
          id={`sync-config-${dimension}-title`}
          className="text-lg font-black uppercase tracking-tighter text-text-base"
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
        onPick={handlePick}
        placeholder={placeholder}
        disabled={disabled}
      />
    </section>
  )
}
