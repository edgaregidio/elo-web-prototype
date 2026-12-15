import { AlertTriangle } from 'lucide-react'
import { useOptionNames } from '../hooks/use-option-names'
import {
  DIMENSION_LABELS,
  optionLabel,
  type DimensionNames,
  type OptionNames,
} from '../sync-config-labels'
import type { Narrowing } from '../sync-config-state'

function NarrowingLine({
  dimension,
  narrowing,
  idNames,
}: {
  dimension: string
  narrowing: Narrowing
  idNames: OptionNames
}) {
  const list = narrowing.ids.map((id) => optionLabel(id, idNames)).join(', ')
  return (
    <li>
      <span className="font-semibold">{dimension}:</span>{' '}
      {narrowing.kind === 'restricted'
        ? `passa de TODOS para só ${list}. Os demais deixam de sincronizar.`
        : `${list} deixa(m) de sincronizar.`}
    </li>
  )
}

/** Tipos de brinde são POR parceiro: os nomes deles não estão nos mapas da página. */
function GiftTypesNarrowingItem({
  narrowing,
  partnerNames,
}: {
  narrowing: Narrowing
  partnerNames: OptionNames
}) {
  const giftTypeNames = useOptionNames('gift-types', narrowing.ids, narrowing.partner)
  return (
    <NarrowingLine
      dimension={`${DIMENSION_LABELS.giftTypes} de ${optionLabel(narrowing.partner ?? '', partnerNames)}`}
      narrowing={narrowing}
      idNames={giftTypeNames}
    />
  )
}

function NarrowingItem({ narrowing, names }: { narrowing: Narrowing; names: DimensionNames }) {
  if (narrowing.dimension === 'giftTypes') {
    return <GiftTypesNarrowingItem narrowing={narrowing} partnerNames={names.partners} />
  }
  return (
    <NarrowingLine
      dimension={DIMENSION_LABELS[narrowing.dimension]}
      narrowing={narrowing}
      idNames={names[narrowing.dimension]}
    />
  )
}

/**
 * Aviso de ESTREITAMENTO: o que sai do filtro em relação à versão
 * publicada. O ponto do aviso é o que NÃO acontece: os dados que já estão
 * no Elo não somem sozinhos — a limpeza continua manual (decisão da epic
 * PP-232: estreitar pode estourar o `TAIL_HARD_DELETE_CAP` do gav-tse).
 */
export function NarrowingWarning({
  narrowings,
  names,
}: {
  narrowings: Narrowing[]
  /** Nomes resolvidos pela página, inclusive dos ids que estão saindo. */
  names: DimensionNames
}) {
  if (narrowings.length === 0) return null

  return (
    <div
      role="alert"
      aria-label="Aviso de estreitamento"
      className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-amber-800 dark:text-amber-300"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle size={20} className="shrink-0 mt-0.5" />
        <div className="space-y-2 text-sm">
          <p className="font-semibold">Esta mudança estreita o que sincroniza</p>
          <ul className="list-disc pl-5 space-y-1 font-medium">
            {narrowings.map((narrowing) => (
              <NarrowingItem
                key={`${narrowing.dimension}-${narrowing.partner ?? ''}`}
                narrowing={narrowing}
                names={names}
              />
            ))}
          </ul>
          <p className="font-bold">
            Os dados que já estão no Elo NÃO são apagados automaticamente. Eles param de ser
            atualizados, e a limpeza continua manual.
          </p>
        </div>
      </div>
    </div>
  )
}
