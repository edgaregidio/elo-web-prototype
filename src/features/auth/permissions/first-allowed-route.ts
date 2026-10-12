import type { PermissionFlag } from './permissions.catalog'

/**
 * A primeira tela que o perfil pode abrir — nunca `/relatorios` fixo.
 * `/vouchers` exige `canReadQrCodeAndCode` (PP-98): sem nenhuma permissão, o
 * fallback é `/`, que a Início (`Home`) sempre sabe mostrar (bloco por
 * perfil, ou os atalhos visíveis — nunca uma lista que a API recusaria).
 */
export function getFirstAllowedRoute(hasPermission: (p: PermissionFlag) => boolean): string {
  if (hasPermission('canViewMonthlyHistory')) return '/relatorios'
  if (hasPermission('canValidateVouchers')) return '/consultar'
  if (hasPermission('canManageMasterData')) return '/parceiros'
  if (hasPermission('canManageUsers')) return '/usuarios'
  if (hasPermission('canReadQrCodeAndCode')) return '/vouchers'
  return '/'
}
