import { COMPANY_PARAM, PERIOD_PARAM, UNIT_PARAM } from './context-params'
import { contextSupportFor } from './context-support'
import type { WorkContext } from './use-work-context'

/**
 * `to` carregando o contexto de trabalho já validado (PP-98): a empresa
 * sempre, e o período e as salas só se a tela de destino filtra por eles —
 * levar `?periodo=` para uma tela que não o usa seria um filtro fantasma.
 * Lê o contexto do `WorkContextProvider`, nunca a query crua, para não
 * repassar um `?empresa` ainda não validado ou já recusado.
 */
export function contextHref(
  to: string,
  context: Pick<WorkContext, 'companyId' | 'period' | 'unitIds'>,
): string {
  const support = contextSupportFor(to)
  const params = new URLSearchParams()
  if (context.companyId) params.set(COMPANY_PARAM, context.companyId)
  if (support.period && context.period) params.set(PERIOD_PARAM, context.period)
  if (support.unit) for (const id of context.unitIds) params.append(UNIT_PARAM, id)
  const search = params.toString()
  return search ? `${to}?${search}` : to
}
