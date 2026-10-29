import type { PayoutsGroupBy, PayoutsParams } from '../../../features/reports/types/reports.types'
import type { ReportContext } from '../use-report-context'

/** Por parceiro, empresa e sala não vão: `groupBy=establishment` + `company`/`salesUnit` é 400. */
export const PARTNER_GROUP_STRUCTURE_NOTE =
  'Por parceiro, a empresa e a sala do cabeçalho não se aplicam: o repasse é por parceiro e não se divide por empresa ou sala.'

/**
 * PP-752: com `structureFiltered`, a API não leu o extrato — somou ao vivo o
 * consumo dos vouchers que a conta vê, sem as exceções (que não têm empresa
 * nem sala). Vale para Repasse por parceiro e Pendências.
 */
export const STRUCTURE_FILTERED_NOTE =
  'Com o seu recorte de empresa/sala, o valor é só o consumo dos vouchers que você vê, sem as exceções do extrato.'

/**
 * Qual agrupamento pedir (D-T16-8, revisto no self-review). `groupBy=establishment`
 * com `company`/`salesUnit` é 400 na API, então "por parceiro" vai SEM a
 * estrutura (e a tela diz isso). Com empresa ou sala no recorte, o padrão é
 * "por empresa" — o que segue o cabeçalho —, mas "por parceiro" continua
 * escolhível: no modo com mais de um vínculo o cabeçalho não tem "todas as
 * empresas", e bloquear a opção seria um beco sem saída.
 */
export function payoutsRequest(ctx: ReportContext): {
  params: PayoutsParams
  groupBy: PayoutsGroupBy
  structureInScope: boolean
} {
  const structureInScope = Boolean(ctx.scope.company) || (ctx.scope.salesUnit?.length ?? 0) > 0
  const groupBy: PayoutsGroupBy =
    ctx.filters.group === 'parceiro'
      ? 'establishment'
      : ctx.filters.group === 'empresa' || structureInScope
        ? 'company'
        : 'establishment'
  const params: PayoutsParams =
    groupBy === 'establishment'
      ? { from: ctx.scope.from, to: ctx.scope.to, establishment: ctx.scope.establishment, groupBy }
      : { ...ctx.scope, groupBy }
  return { params, groupBy, structureInScope }
}
