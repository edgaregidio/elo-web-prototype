import { useState } from 'react'
import { Combobox } from '../../../components/common/Combobox'
import { useOptionNames } from '../hooks/use-option-names'
import { mergeNames, optionLabel } from '../sync-config-labels'
import { setPartnerGiftTypes } from '../sync-config-state'
import type { SyncConfigOption, SyncFilterDocument } from '../types/sync-config.types'
import { OptionChips, OptionPicker } from './OptionSelection'

type Names = ReadonlyMap<string, string>

/**
 * Os tipos de brinde POR parceiro (`giftTypes` do gav-tse). Parceiro sem
 * restrição carrega todos os seus tipos — o padrão. Restringir é escolher o
 * parceiro e, dentro dele, os tipos que entram.
 */
export function GiftTypesSection({
  document,
  onChange,
  disabled = false,
}: {
  document: SyncFilterDocument
  onChange: (next: SyncFilterDocument) => void
  disabled?: boolean
}) {
  const restricted = Object.keys(document.giftTypes)
  const partnerIds = [...new Set([...document.partners, ...restricted])]
  const fetched = useOptionNames('partners', partnerIds)
  const [learned, setLearned] = useState<Names>(() => new Map())
  const partnerNames = mergeNames(fetched, learned)

  function restrict(partner: string) {
    if (partner in document.giftTypes) return
    onChange(setPartnerGiftTypes(document, partner, []))
  }

  function handlePickPartner(item: SyncConfigOption) {
    setLearned((prev) => mergeNames(prev, new Map([[item.id, item.name]])))
    restrict(item.id)
  }

  // Com a lista de parceiros preenchida, só eles podem ter restrição: o
  // gav-tse recusa uma chave de `giftTypes` fora de `partners`.
  const listedUnrestricted = document.partners.filter((id) => !(id in document.giftTypes))

  return (
    <section
      aria-labelledby="sync-config-gift-types-title"
      className="rounded-3xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div>
        <h2
          id="sync-config-gift-types-title"
          className="text-lg font-black uppercase tracking-tighter text-text-base"
        >
          Tipos de brinde por parceiro
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          Parceiro sem restrição traz todos os seus tipos de brinde. Restrinja para trazer só os
          tipos escolhidos.
        </p>
      </div>

      {restricted.length === 0 && (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm font-bold text-text-muted">
          Nenhuma restrição: todos os tipos de brinde dos parceiros sincronizados entram.
        </p>
      )}

      {restricted.map((partner) => (
        <PartnerGiftTypes
          key={partner}
          partner={partner}
          partnerLabel={optionLabel(partner, partnerNames)}
          types={document.giftTypes[partner]}
          notListed={document.partners.length > 0 && !document.partners.includes(partner)}
          onChange={(types) => onChange(setPartnerGiftTypes(document, partner, types))}
          disabled={disabled}
        />
      ))}

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-text-muted">
          Restringir os tipos de um parceiro
        </p>
        {document.partners.length > 0 ? (
          <Combobox
            value={null}
            onChange={(id) => id && restrict(id)}
            options={listedUnrestricted.map((id) => ({
              value: id,
              label: optionLabel(id, partnerNames),
            }))}
            placeholder="Escolher parceiro da lista acima..."
            emptyMessage="Todos os parceiros da lista já têm restrição."
            disabled={disabled}
            clearable={false}
          />
        ) : (
          <OptionPicker
            dimension="partners"
            onPick={handlePickPartner}
            placeholder="Buscar parceiro pelo nome..."
            disabled={disabled}
          />
        )}
      </div>
    </section>
  )
}

function PartnerGiftTypes({
  partner,
  partnerLabel,
  types,
  notListed,
  onChange,
  disabled,
}: {
  partner: string
  partnerLabel: string
  types: string[]
  /** A lista de Parceiros está preenchida e não inclui este: o gav-tse recusa a chave. */
  notListed: boolean
  /** `null` remove a restrição: o parceiro volta a trazer todos os tipos. */
  onChange: (types: string[] | null) => void
  disabled: boolean
}) {
  const fetched = useOptionNames('gift-types', types, partner)
  const [learned, setLearned] = useState<Names>(() => new Map())
  const names = mergeNames(fetched, learned)

  function handlePick(item: SyncConfigOption) {
    setLearned((prev) => mergeNames(prev, new Map([[item.id, item.name]])))
    if (!types.includes(item.id)) onChange([...types, item.id])
  }

  return (
    <div
      role="group"
      aria-label={`Tipos de brinde de ${partnerLabel}`}
      className="rounded-2xl border border-border bg-input/40 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-black text-text-base">{partnerLabel}</p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(null)}
          className="text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
        >
          Liberar todos os tipos
        </button>
      </div>

      {notListed && (
        <p className="text-xs font-semibold text-red-500">
          Este parceiro não está na lista de Parceiros acima: acrescente-o lá ou libere todos os
          tipos dele.
        </p>
      )}

      {types.length === 0 ? (
        <p className="text-xs font-semibold text-red-500">
          Escolha ao menos um tipo, ou libere todos os tipos deste parceiro. Uma lista vazia é
          recusada pelo gav-tse.
        </p>
      ) : (
        <OptionChips
          ids={types}
          names={names}
          onRemove={(id) => onChange(types.filter((type) => type !== id))}
          disabled={disabled}
        />
      )}

      <OptionPicker
        dimension="gift-types"
        partner={partner}
        onPick={handlePick}
        placeholder="Buscar tipo de brinde pelo nome..."
        disabled={disabled}
      />
    </div>
  )
}
