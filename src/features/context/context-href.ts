import type { PermissionRequirement } from '../auth/permissions/permission-requirement'
import { COMPANY_PARAM, PERIOD_PARAM, UNIT_PARAM } from './context-params'
import { contextSupportFor } from './context-support'
import type { WorkContext } from './use-work-context'

/**
 * `to` carregando o contexto de trabalho já validado (PP-98).
 *
 * - A empresa só vai quando é uma escolha desta sessão (`companyExplicit`)
 *   ou quando a tela de destino filtra por ela. A empresa que veio só do
 *   padrão (1 vínculo) ou da guardada fica em memória: levá-la no link a
 *   promoveria a escolha explícita na volta, e cada navegação sem `?empresa`
 *   ganharia uma correção extra (review do #86).
 * - O período e as salas só vão se a tela de destino filtra por eles: levar
 *   `?periodo=` para uma tela que não o usa seria um filtro fantasma.
 *
 * Lê o contexto do `WorkContextProvider`, nunca a query crua, para não
 * repassar um `?empresa` ainda não validado ou já recusado. `can` decide as
 * telas cujo suporte depende de permissão (ver `contextSupportFor`).
 */
export function contextHref(
  to: string,
  context: Pick<WorkContext, 'companyId' | 'companyExplicit' | 'period' | 'unitIds'>,
  can?: (requirement: PermissionRequirement) => boolean,
): string {
  const support = contextSupportFor(to, can)
  const params = new URLSearchParams()
  if (context.companyId && (context.companyExplicit || support.company)) {
    params.set(COMPANY_PARAM, context.companyId)
  }
  if (support.period && context.period) params.set(PERIOD_PARAM, context.period)
  if (support.unit) for (const id of context.unitIds) params.append(UNIT_PARAM, id)
  const search = params.toString()
  return search ? `${to}?${search}` : to
}
