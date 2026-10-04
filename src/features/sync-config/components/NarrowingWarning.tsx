import { AlertTriangle } from 'lucide-react'
import { useOptionNames } from '../hooks/use-option-names'
import { DIMENSION_LABELS, optionLabel } from '../sync-config-labels'
import type { Narrowing } from '../sync-config-state'

function NarrowingItem({ narrowing }: { narrowing: Narrowing }) {
  const isGiftTypes = narrowing.dimension === 'giftTypes'
  const names = useOptionNames(
    narrowing.dimension === 'giftTypes' ? 'gift-types' : narrowing.dimension,
    narrowing.ids,
    narrowing.partner,
  )
  const partnerNames = useOptionNames(
    'partners',
    isGiftTypes && narrowing.partner ? [narrowing.partner] : [],
  )

  const dimension = isGiftTypes
    ? `${DIMENSION_LABELS.giftTypes} de ${optionLabel(narrowing.partner ?? '', partnerNames)}`
    : DIMENSION_LABELS[narrowing.dimension]
  const list = narrowing.ids.map((id) => optionLabel(id, names)).join(', ')

  return (
    <li>
      <span className="font-black">{dimension}:</span>{' '}
      {narrowing.kind === 'restricted'
        ? `passa de TODOS para só ${list}. Os demais deixam de sincronizar.`
        : `${list} deixa(m) de sincronizar.`}
    </li>
  )
}

/**
 * Aviso de ESTREITAMENTO: o que sai do filtro em relação à versão
 * publicada. O ponto do aviso é o que NÃO acontece: os dados que já estão
 * no Elo não somem sozinhos — a limpeza continua manual (decisão da epic
 * PP-232: estreitar pode estourar o `TAIL_HARD_DELETE_CAP` do gav-tse).
 */
export function NarrowingWarning({ narrowings }: { narrowings: Narrowing[] }) {
  if (narrowings.length === 0) return null

  return (
    <div
      role="alert"
      aria-label="Aviso de estreitamento"
      className="rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5 text-amber-800 dark:text-amber-300"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle size={20} className="shrink-0 mt-0.5" />
        <div className="space-y-2 text-sm">
          <p className="font-black">Esta mudança estreita o que sincroniza</p>
          <ul className="list-disc pl-5 space-y-1 font-medium">
            {narrowings.map((narrowing) => (
              <NarrowingItem
                key={`${narrowing.dimension}-${narrowing.partner ?? ''}`}
                narrowing={narrowing}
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
