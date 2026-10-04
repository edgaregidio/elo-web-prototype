import { X } from 'lucide-react'
import { Combobox } from '../../../components/common/Combobox'
import { PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { useQueryClient } from '@tanstack/react-query'

/** Teto do pedido de opções (as listagens da API não passam disso). */
const PICKER_MAX_PAGE = 200
import { listSyncConfigOptions } from '../api/sync-config-api'
import { optionLabel, type OptionNames } from '../sync-config-labels'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** Os ids escolhidos, como etiquetas removíveis — sempre pelo nome, nunca só o id. */
export function OptionChips({
  ids,
  names,
  onRemove,
  disabled = false,
}: {
  ids: readonly string[]
  names: OptionNames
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
  exclude = [],
}: {
  dimension: SyncConfigOptionDimension
  partner?: string
  /** Ids já escolhidos: não aparecem como opção (escolhê-los não faria nada). */
  exclude?: readonly string[]
  onPick: (item: SyncConfigOption) => void
  placeholder: string
  disabled?: boolean
}) {
  const queryClient = useQueryClient()
  const namespace = `sync-config-${dimension}${partner ? `-${partner}` : ''}`
  return (
    <Combobox<SyncConfigOption>
      namespace={namespace}
      value={null}
      onChange={() => {}}
      onSelectItem={(item) => {
        onPick(item)
        // A lista em cache ainda traz o item recém-escolhido: na próxima
        // abertura ela é refeita (com ele já excluído).
        void queryClient.invalidateQueries({
          queryKey: ['searchable-options', namespace, 'list'],
        })
      }}
      fetchOptions={async (search) => {
        // Pede a mais o que vai ser descartado (até o teto), para os já
        // escolhidos não esvaziarem a página e esconderem os demais.
        const page = await listSyncConfigOptions(dimension, {
          search: search || undefined,
          partner,
          limit: Math.min(PICKER_PAGE_SIZE + exclude.length, PICKER_MAX_PAGE),
        })
        const chosen = new Set(exclude)
        const items = page.items.filter((item) => !chosen.has(item.id))
        return { ...page, items, total: page.total - (page.items.length - items.length) }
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
