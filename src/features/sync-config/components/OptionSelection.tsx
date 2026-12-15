import { useId, useMemo, useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { Combobox } from '../../../components/common/Combobox'
import { WIDE_PICKER_PAGE_SIZE } from '../../../constants/pagination'
import { listSyncConfigOptions } from '../api/sync-config-api'
import { optionLabel, type OptionNames } from '../sync-config-labels'
import { canonicalId } from '../sync-config-state'
import type { SyncConfigOption, SyncConfigOptionDimension } from '../types/sync-config.types'

/** O teto `int4` dos ids do TSE que o voucher-api aceita (`syncFilterEndpointId`). */
const MAX_TSE_ID = 2_147_483_647

/**
 * Acrescentar um id do TSE DIGITADO. Os seletores por nome listam só o que o
 * Elo já espelha — o que o filtro em vigor admite —, então um tenant,
 * unidade, parceiro ou tipo que o filtro nunca deixou passar não aparece
 * neles. Alargar o filtro é por aqui: o `PATCH` aceita qualquer id canônico.
 */
export function IdEntry({
  label,
  exclude,
  onAdd,
  disabled = false,
}: {
  /** O que o id identifica, ex.: "empresa" — vai no rótulo acessível. */
  label: string
  exclude: readonly string[]
  onAdd: (id: string) => void
  disabled?: boolean
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const errorId = useId()

  function submit(event: FormEvent) {
    event.preventDefault()
    const id = canonicalId(value.trim())
    if (id === null || Number(id) > MAX_TSE_ID) {
      setError('Digite o id do TSE: só dígitos, sem zero à esquerda.')
      return
    }
    if (exclude.includes(id)) {
      setError(`O ID ${id} já está na lista.`)
      return
    }
    onAdd(id)
    setValue('')
    setError(null)
  }

  return (
    <form onSubmit={submit} className="space-y-1">
      <div className="flex gap-2">
        <input
          type="text"
          inputMode="numeric"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setError(null)
          }}
          disabled={disabled}
          placeholder="Ou digite o ID do TSE (para o que ainda não sincroniza)"
          aria-label={`ID do TSE de ${label}`}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm font-medium text-text-base placeholder:text-text-muted disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || value.trim() === ''}
          aria-label={`Adicionar ${label} pelo ID`}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
            disabled || value.trim() === ''
              ? 'border-border bg-page text-text-muted opacity-50 cursor-not-allowed'
              : 'border-primary bg-primary text-white hover:bg-primary-hover cursor-pointer'
          }`}
        >
          <Plus size={14} />
          Adicionar ID
        </button>
      </div>
      {error && (
        <p id={errorId} className="text-xs font-semibold text-red-500">
          {error}
        </p>
      )}
    </form>
  )
}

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
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-page px-3 py-1.5 text-xs font-medium text-text-base"
          >
            <span>{label}</span>
            <button
              type="button"
              aria-label={`Remover ${label}`}
              disabled={disabled}
              onClick={() => onRemove(id)}
              className="rounded-md p-0.5 text-text-muted hover:bg-red-500/10 hover:text-red-500 cursor-pointer disabled:opacity-50 transition-colors"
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
 * O texto secundário de uma opção: de quem ela é (a sigla da empresa, a
 * empresa da unidade, o parceiro do tipo de brinde), o id do TSE e, se for
 * o caso, que ela foi apagada no TSE — selecionável, mas quase sempre o id
 * errado.
 */
function optionHint(item: SyncConfigOption): string {
  const owner = item.acronym ?? item.tenantName ?? item.partnerName
  return [owner, `ID ${item.tseId}`, item.orphaned ? 'apagado no TSE' : null]
    .filter((part): part is string => !!part)
    .join(' · ')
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
  /** Em `gift-types`: o id do TSE do parceiro cujos tipos são listados. */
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
    return (item: SyncConfigOption) => !excluded.has(item.tseId)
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
          partnerTseId: partner,
          limit: WIDE_PICKER_PAGE_SIZE,
        })
      }
      // Os já escolhidos saem NA EXIBIÇÃO, não na busca: o cache (por termo)
      // fica intacto — remover uma etiqueta faz o item voltar à lista na hora,
      // e dois pickers da mesma dimensão não leem um o filtro do outro.
      filterOption={filterOption}
      getId={(item) => item.tseId}
      getLabel={(item) => item.name}
      getHint={optionHint}
      placeholder={placeholder}
      disabled={disabled}
      clearable={false}
    />
  )
}
