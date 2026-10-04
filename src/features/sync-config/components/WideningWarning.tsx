import { Info } from 'lucide-react'
import { DIMENSION_LABELS, optionLabel } from '../sync-config-labels'
import type { Widening } from '../sync-config-state'

const TO_ALL: Record<Exclude<Widening['dimension'], 'giftTypes'>, string> = {
  tenants: 'passa a sincronizar TODAS as empresas (sem restrição).',
  units: 'passa a sincronizar TODAS as unidades (sem restrição).',
  partners: 'passa a sincronizar TODOS os parceiros (sem restrição).',
}

function WideningItem({
  widening,
  partnerNames,
}: {
  widening: Widening
  partnerNames: ReadonlyMap<string, string>
}) {
  if (widening.dimension === 'giftTypes') {
    return (
      <li>
        <span className="font-black">
          {DIMENSION_LABELS.giftTypes} de {optionLabel(widening.partner ?? '', partnerNames)}:
        </span>{' '}
        a restrição sai e o parceiro passa a trazer TODOS os seus tipos de brinde.
      </li>
    )
  }
  return (
    <li>
      <span className="font-black">{DIMENSION_LABELS[widening.dimension]}:</span>{' '}
      {TO_ALL[widening.dimension]}
    </li>
  )
}

/**
 * Aviso de ALARGAMENTO para "tudo": tirar o último item de uma lista não a
 * deixa vazia de efeito — no gav-tse, lista vazia é TODOS. Um clique a mais
 * num "x" pode passar a sincronizar o TSE inteiro de uma dimensão.
 */
export function WideningWarning({
  widenings,
  partnerNames,
}: {
  widenings: Widening[]
  /** Nomes de parceiros resolvidos pela página. */
  partnerNames: ReadonlyMap<string, string>
}) {
  if (widenings.length === 0) return null

  return (
    <div
      role="alert"
      aria-label="Aviso de alargamento"
      className="rounded-3xl border border-blue-500/30 bg-blue-500/10 p-5 text-blue-800 dark:text-blue-300"
    >
      <div className="flex items-start gap-3">
        <Info size={20} className="shrink-0 mt-0.5" />
        <div className="space-y-2 text-sm">
          <p className="font-black">Esta mudança tira restrições: lista vazia é TODOS</p>
          <ul className="list-disc pl-5 space-y-1 font-medium">
            {widenings.map((widening) => (
              <WideningItem
                key={`${widening.dimension}-${widening.partner ?? ''}`}
                widening={widening}
                partnerNames={partnerNames}
              />
            ))}
          </ul>
          <p className="font-bold">
            Confira se é isso mesmo: o gav-tse passa a trazer esses dados para o Elo.
          </p>
        </div>
      </div>
    </div>
  )
}
