import type { PayoutsGroupBy, PayoutsParams } from '../../../features/reports/types/reports.types'
import type { ReportContext } from '../use-report-context'

export const PARTNER_GROUP_BLOCKED =
  'Por parceiro não aceita recorte de empresa ou sala (o repasse é por parceiro e não se divide). Limpe a empresa/sala no cabeçalho.'

/** T27: a rota por parceiro não aplica a visibilidade por empresa/sala do usuário. */
export const PARTNER_GROUP_VISIBILITY_NOTE =
  'Por parceiro, o repasse considera todos os parceiros do seu acesso, sem o recorte de empresa.'

/**
 * Qual agrupamento a rota aceita. Com empresa ESCOLHIDA ou sala, só "por
 * empresa": `groupBy=establishment` + `company`/`salesUnit` é 400 na API
 * (D-T16-8). Com o vínculo único (empresa implícita), "por parceiro" segue
 * permitido e vai sem `company` — o token já recorta.
 */
export function payoutsRequest(ctx: ReportContext): {
  params: PayoutsParams
  groupBy: PayoutsGroupBy
  partnerBlocked: boolean
} {
  const structureChosen =
    (ctx.scope.salesUnit?.length ?? 0) > 0 || (Boolean(ctx.scope.company) && !ctx.companyImplicit)
  const wanted: PayoutsGroupBy = ctx.filters.group === 'empresa' ? 'company' : 'establishment'
  const groupBy: PayoutsGroupBy = structureChosen ? 'company' : wanted
  const params: PayoutsParams =
    groupBy === 'establishment'
      ? { from: ctx.scope.from, to: ctx.scope.to, establishment: ctx.scope.establishment, groupBy }
      : { ...ctx.scope, groupBy }
  return { params, groupBy, partnerBlocked: structureChosen }
}
