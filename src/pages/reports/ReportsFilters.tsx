import { Combobox, PICKER_PAGE_SIZE } from '../../components/common/Combobox'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { isValidPeriod } from '../../features/context/current-period'
import {
  getEstablishment,
  listEstablishments,
} from '../../features/establishments/api/establishments-api'
import { FROM_PARAM, PARTNER_PARAM, TAB_SUPPORT, TO_PARAM } from './report-filters'
import type { ReportContext } from './use-report-context'

/** Quem pode buscar parceiros: as flags que `GET /establishments` aceita (AC5, sem 403). */
const PARTNER_PICKER_REQUIREMENT = { any: ['canManageMasterData', 'canReviewStatements'] } as const

const fieldClass =
  'rounded-xl border border-border bg-input px-3 py-2 text-sm font-bold text-text-base disabled:opacity-40'
const labelClass = 'flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-text-muted'

/**
 * A barra da página: período (`?de=&ate=`) e parceiro (`?parceiro=`). Empresa
 * e sala vêm do cabeçalho de contexto. O que a aba atual não aceita fica
 * desabilitado, com a nota da aba explicando por quê.
 */
export function ReportsFilters({ ctx }: { ctx: ReportContext }) {
  const { can, isCentral } = usePermission()
  const support = TAB_SUPPORT[ctx.filters.tab]
  const canPickPartner = isCentral && can({ any: [...PARTNER_PICKER_REQUIREMENT.any] })
  const structureIgnored = !support.structure && (ctx.companyId !== null || ctx.unitIds.length > 0)

  const setMonth = (param: string) => (value: string) => {
    if (value === '' || isValidPeriod(value)) ctx.setParam(param, value || null)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <label className={labelClass}>
          De
          <input
            type="month"
            aria-label="De"
            className={fieldClass}
            value={support.period ? ctx.filters.from : ''}
            disabled={!support.period}
            onChange={(e) => setMonth(FROM_PARAM)(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Até
          <input
            type="month"
            aria-label="Até"
            className={fieldClass}
            value={support.period ? ctx.filters.to : ''}
            disabled={!support.period}
            onChange={(e) => setMonth(TO_PARAM)(e.target.value)}
          />
        </label>
        {canPickPartner && (
          <label className={labelClass}>
            Parceiro
            <Combobox
              size="sm"
              namespace="reports-partner"
              value={ctx.filters.partner ?? null}
              onChange={(id) => ctx.setParam(PARTNER_PARAM, id)}
              fetchOptions={(search) =>
                listEstablishments({ search: search || undefined, limit: PICKER_PAGE_SIZE })
              }
              fetchById={getEstablishment}
              getId={(e) => e.id}
              getLabel={(e) => e.name}
              placeholder="Todos os parceiros"
              disabled={!support.partner}
            />
          </label>
        )}
      </div>
      {support.note && <p className="text-xs font-bold text-text-muted">{support.note}</p>}
      {structureIgnored && (
        <p className="text-xs font-bold text-text-muted">
          A empresa e a sala do cabeçalho não se aplicam a esta aba.
        </p>
      )}
    </div>
  )
}
