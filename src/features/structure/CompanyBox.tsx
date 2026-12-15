import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Company } from '../companies/types/company.types'
import { listCompanyUnits } from '../companies/api/companies-api'
import { queryKeys } from '../../lib/query/query-keys'
import { StatusBadge } from '../../components/list/StatusBadge'
import { policyStatusBadge } from './policy-status-badge'
import { UnitBox } from './UnitBox'

interface CompanyBoxProps {
  company: Company
  expanded: boolean
  onToggle: () => void
}

/**
 * Caixa de uma empresa (PP-107, escopo reduzido): dados + política efetiva
 * sempre visíveis; as salas só carregam (`GET /companies/{id}/units`) na
 * primeira vez que a caixa abre — `enabled: expanded`, nunca ao montar a
 * árvore inteira.
 */
export function CompanyBox({ company, expanded, onToggle }: CompanyBoxProps) {
  const policyBadge = policyStatusBadge(company.policy)
  const unitsQuery = useQuery({
    queryKey: queryKeys.companies.units(company.id, { limit: 200 }),
    queryFn: () => listCompanyUnits(company.id, { limit: 200 }),
    enabled: expanded,
  })

  return (
    <div
      id={`company-box-${company.id}`}
      className="rounded-[28px] border border-border bg-card/40 p-5 md:p-6 shadow-sm"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-start justify-between gap-3 text-left"
      >
        <div className="flex items-start gap-3 min-w-0">
          {expanded ? (
            <ChevronDown size={18} className="mt-1 shrink-0 text-text-muted" />
          ) : (
            <ChevronRight size={18} className="mt-1 shrink-0 text-text-muted" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-base truncate">
              {company.name}
              {company.acronym && (
                <span className="ml-2 text-xs font-medium text-text-muted">{company.acronym}</span>
              )}
            </p>
            {company.document && (
              <p className="text-xs text-text-muted mt-0.5">{company.document}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <StatusBadge tone={policyBadge.tone} label={policyBadge.label} />
          {company.policy.syncVouchers && <StatusBadge tone="slate" label="Vouchers → TSE" />}
          {company.policy.sendIssuedEmail && <StatusBadge tone="slate" label="E-mail na emissão" />}
        </div>
      </button>

      {expanded && (
        <div className="mt-4 space-y-3 pl-6">
          {unitsQuery.isPending && (
            <p role="status" className="text-xs font-medium text-text-muted">
              Carregando salas...
            </p>
          )}
          {unitsQuery.isError && (
            <div>
              <p role="alert" className="text-xs font-medium text-red-500">
                Não foi possível carregar as salas.
              </p>
              <button
                type="button"
                onClick={() => void unitsQuery.refetch()}
                className="mt-2 text-xs font-semibold text-primary cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          )}
          {unitsQuery.isSuccess && unitsQuery.data.items.length === 0 && (
            <p className="text-xs text-text-muted">Nenhuma sala cadastrada.</p>
          )}
          {unitsQuery.data?.items.map((unit) => (
            <UnitBox key={unit.id} unit={unit} />
          ))}
        </div>
      )}
    </div>
  )
}
