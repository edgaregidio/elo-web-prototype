import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { currentPeriod } from '../../features/context/current-period'
import { useWorkContext } from '../../features/context/use-work-context'
import type { ReportScopeParams } from '../../features/reports/types/reports.types'
import {
  canPickPartner as partnerPickerVisible,
  parseReportFilters,
  TAB_SUPPORT,
  type ReportFilters,
} from './report-filters'

export interface ReportContext {
  filters: ReportFilters
  /** Troca (ou apaga, com `null`) um parâmetro da URL, preservando os outros. */
  setParam(name: string, value: string | null): void
  /** O recorte que a aba ATUAL aceita — só os filtros que a rota dela entende. */
  scope: ReportScopeParams
  /** Empresa/salas do contexto, antes do corte por aba. */
  companyId: string | null
  unitIds: string[]
}

/**
 * Os filtros de `/relatorios`: período e parceiro da própria página
 * (`?de=&ate=&parceiro=`), empresa e salas do cabeçalho de contexto
 * (`?empresa=&sala=`). Cada aba recebe só o que a rota dela aceita.
 */
export function useReportContext(): ReportContext {
  const [searchParams, setSearchParams] = useSearchParams()
  const { companyId, unitIds, mode } = useWorkContext()
  const permission = usePermission()
  // `?parceiro=` só vale para quem enxerga o seletor: senão o filtro ficaria
  // ativo e invisível (um link compartilhado recortaria tudo sem aviso, ou
  // daria 403 a um parceiro). Limpo nos próprios `filters`, a fonte de todo
  // consumidor — não só no `scope` (review high da release PP-26).
  const canPickPartner = partnerPickerVisible(permission)
  const filters = useMemo(() => {
    const parsed = parseReportFilters(searchParams, currentPeriod())
    return canPickPartner ? parsed : { ...parsed, partner: undefined }
  }, [searchParams, canPickPartner])

  const setParam = useCallback(
    (name: string, value: string | null) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (value) next.set(name, value)
          else next.delete(name)
          return next
        },
        { replace: true },
      ),
    [setSearchParams],
  )

  const scope = useMemo<ReportScopeParams>(() => {
    const support = TAB_SUPPORT[filters.tab]
    return {
      from: support.period ? filters.from : undefined,
      to: support.period ? filters.to : undefined,
      establishment: support.partner ? filters.partner : undefined,
      // Vínculo único: a empresa não vai — o token já recorta, e mandá-la
      // marcaria a resposta como recortada (R$ da série e do resumo em null).
      company: support.structure && mode !== 'fixed' ? (companyId ?? undefined) : undefined,
      salesUnit: support.structure && unitIds.length > 0 ? unitIds : undefined,
    }
  }, [filters, companyId, unitIds, mode])

  return { filters, setParam, scope, companyId, unitIds }
}
