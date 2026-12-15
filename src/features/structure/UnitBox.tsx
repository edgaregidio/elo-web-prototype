import { AlertTriangle } from 'lucide-react'
import type { BusinessUnit } from '../companies/types/company.types'
import { StatusBadge } from '../../components/list/StatusBadge'
import { policyStatusBadge } from './policy-status-badge'

const ACTIVE_LABEL: Record<'true' | 'false' | 'null', string> = {
  true: 'Ativa',
  false: 'Inativa',
  null: 'Indefinido',
}

/**
 * Uma sala dentro da caixa da empresa (PP-107, escopo reduzido). Sem
 * indicação de "herdada da empresa" — a API não devolve a política PRÓPRIA
 * da sala separada da efetiva nesta tela; essa distinção vive só no
 * componente de edição da PP-345, ainda não mergeado.
 */
export function UnitBox({ unit }: { unit: BusinessUnit }) {
  const policyBadge = policyStatusBadge(unit.policy)
  const cityLabel = unit.city ? `${unit.city.name} - ${unit.city.uf}` : unit.cityText

  return (
    <div
      id={`unit-box-${unit.id}`}
      className="rounded-2xl border border-border bg-page p-4 min-w-0 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-base truncate">{unit.name}</p>
          {cityLabel ? (
            <p className="text-xs text-text-muted mt-0.5">{cityLabel}</p>
          ) : (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-amber-600">
              <AlertTriangle size={12} /> Sem cidade
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge
            tone={unit.active === true ? 'green' : unit.active === false ? 'red' : 'slate'}
            label={ACTIVE_LABEL[String(unit.active) as 'true' | 'false' | 'null']}
          />
          <StatusBadge tone={policyBadge.tone} label={policyBadge.label} />
        </div>
      </div>
    </div>
  )
}
