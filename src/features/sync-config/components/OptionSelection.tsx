import { X } from 'lucide-react'
import { Combobox, PICKER_PAGE_SIZE } from '../../../components/common/Combobox'
import { listSyncConfigOptions } from '../api/sync-config-api'
import { optionLabel } from '../sync-config-labels'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Os ids escolhidos, como etiquetas removíveis — sempre pelo nome, nunca só o id. */
export function OptionChips({
  ids,
  names,
  onRemove,
  disabled = false,
}: {
  ids: readonly string[]
  names: ReadonlyMap<string, string>
  onRemove: (id: string) => void
  disabled?: boolean
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const label = optionLabel(id, names)
        return (
          <li
            key={id}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-input px-3 py-1.5 text-xs font-bold text-text-base"
          >
            <span>{label}</span>
            <button
              type="button"
              aria-label={`Remover ${label}`}
              disabled={disabled}
              onClick={() => onRemove(id)}
              className="text-text-muted hover:text-red-500 cursor-pointer disabled:opacity-50"
            >
              <X size={14} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Busca por NOME na lista da dimensão e entrega o item escolhido. É o
 * `Combobox` assíncrono do sistema com `value` sempre nulo: escolher
 * ACRESCENTA à lista, e o campo volta vazio para a próxima busca.
 */
export function OptionPicker({
  dimension,
  partner,
  onPick,
  placeholder,
  disabled = false,
}: {
  dimension: SyncConfigOptionDimension
  partner?: string
  onPick: (item: SyncConfigOption) => void
  placeholder: string
  disabled?: boolean
}) {
  return (
    <Combobox<SyncConfigOption>
      namespace={`sync-config-${dimension}${partner ? `-${partner}` : ''}`}
      value={null}
      onChange={() => {}}
      onSelectItem={onPick}
      fetchOptions={(search) =>
        listSyncConfigOptions(dimension, {
          search: search || undefined,
          partner,
          limit: PICKER_PAGE_SIZE,
        })
      }
      // Com `value` sempre nulo o Combobox nunca resolve um id; a função
      // existe porque o componente a exige.
      fetchById={async (id) => {
        const page = await listSyncConfigOptions(dimension, { ids: [id], partner, limit: 1 })
        const item = page.items[0]
        if (!item) throw new Error(`Opção ${id} não encontrada`)
        return item
      }}
      getId={(item) => item.id}
      getLabel={(item) => item.name}
      getHint={(item) => item.description ?? `ID ${item.id}`}
      placeholder={placeholder}
      disabled={disabled}
      clearable={false}
    />
  )
}
