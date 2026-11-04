import type { PermissionFlag } from './permissions.catalog'

/** Início da área do parceiro (PP-526). */
export const PARTNER_HOME = '/parceiro'

/**
 * A primeira tela que o perfil pode abrir — nunca `/relatorios` fixo.
 * `/vouchers` exige `canReadQrCodeAndCode` (PP-98): sem nenhuma permissão, o
 * fallback é `/`, que a Início (`Home`) sempre sabe mostrar (bloco por
 * perfil, ou os atalhos visíveis — nunca uma lista que a API recusaria).
 *
 * `partnerArea` (conta de estabelecimento com a flag `VITE_PARTNER_WEB`
 * ligada — ver `usePartnerArea`): a conta só abre a área do parceiro, então
 * cai direto nela, sem olhar as flags da central.
 */
export function getFirstAllowedRoute(
  hasPermission: (p: PermissionFlag) => boolean,
  { partnerArea = false }: { partnerArea?: boolean } = {},
): string {
  if (partnerArea) return PARTNER_HOME
  if (hasPermission('canViewMonthlyHistory')) return '/relatorios'
  if (hasPermission('canValidateVouchers')) return '/consultar'
  if (hasPermission('canManageMasterData')) return '/parceiros'
  if (hasPermission('canManageUsers')) return '/usuarios'
  if (hasPermission('canReadQrCodeAndCode')) return '/vouchers'
  return '/'
}
