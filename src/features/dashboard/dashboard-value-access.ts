import type { PermissionRequirement } from '../auth/permissions/permission-requirement'

/**
 * Quem recebe o valor em R$ de `GET /dashboard/summary` e `/dashboard/series`
 * (PP-773/PP-829): a mesma regra de `hasDetailedVoucherTotalsAccess` da API —
 * `canViewDetailedStatement`, ou conta de estabelecimento com
 * `canViewMonthlyHistory` (o próprio valor). Sem isso a API OMITE
 * `totalDueCents`/`consumedValueCents` (nunca manda 0 nem `null`).
 *
 * A tela já decide pela presença do campo; esta regra cobre o caso que a
 * presença não resolve: um período sem nenhum extrato, onde não há campo
 * nenhum para faltar e a soma daria "R$ 0,00" a quem não pode ver valor.
 * Erra para esconder: contra uma API anterior ao PP-773 (que ainda manda o
 * campo) a central sem `canViewDetailedStatement` também passa a ver "—".
 */
export function hasDashboardValueAccess(
  can: (requirement: PermissionRequirement) => boolean,
  isCentral: boolean,
): boolean {
  return can('canViewDetailedStatement') || (!isCentral && can('canViewMonthlyHistory'))
}
