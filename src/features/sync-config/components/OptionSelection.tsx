import { useMemo } from 'react'
import { X } from 'lucide-react'
import { Combobox } from '../../../components/common/Combobox'
import { PICKER_MAX_PAGE_SIZE } from '../../../constants/pagination'

/** Página do seletor da configuração: folga para os já escolhidos escondidos. */
const SYNC_PICKER_PAGE_SIZE = Math.min(50, PICKER_MAX_PAGE_SIZE)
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
  const namespace = `sync-config-${dimension}${partner ? `-${partner}` : ''}`
  // Estável enquanto o conjunto não muda: a lista visível do Combobox só é
  // refeita quando os escolhidos mudam, não a cada render da página.
  const excludeKey = [...exclude].sort().join(',')
  const filterOption = useMemo(() => {
    const excluded = new Set(excludeKey ? excludeKey.split(',') : [])
    return (item: SyncConfigOption) => !excluded.has(item.id)
  }, [excludeKey])
  return (
    <Combobox<SyncConfigOption>
      namespace={namespace}
      value={null}
      onChange={() => {}}
      onSelectItem={onPick}
      fetchOptions={(search) =>
        // Página FIXA (o cache é por termo buscado, não por tamanho), maior que
        // a dos outros pickers: os já escolhidos são escondidos na exibição e
        // não devem esvaziá-la — se esvaziarem, o Combobox pede para refinar.
        listSyncConfigOptions(dimension, {
          search: search || undefined,
          partner,
          limit: SYNC_PICKER_PAGE_SIZE,
        })
      }
      // Os já escolhidos saem NA EXIBIÇÃO, não na busca: o cache (por termo)
      // fica intacto — remover uma etiqueta faz o item voltar à lista na hora,
      // e dois pickers da mesma dimensão não leem um o filtro do outro.
      filterOption={filterOption}
      getId={(item) => item.id}
      getLabel={(item) => item.name}
      getHint={(item) => item.description ?? `ID ${item.id}`}
      placeholder={placeholder}
      disabled={disabled}
      clearable={false}
    />
  )
}
