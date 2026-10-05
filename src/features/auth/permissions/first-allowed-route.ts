import type { PermissionFlag } from './permissions.catalog'

/** A primeira tela que o perfil pode abrir — nunca `/dashboard` fixo. */
export function getFirstAllowedRoute(hasPermission: (p: PermissionFlag) => boolean): string {
  if (hasPermission('canViewMonthlyHistory')) return '/dashboard'
  if (hasPermission('canValidateVouchers')) return '/verification'
  if (hasPermission('canManageMasterData')) return '/partners'
  if (hasPermission('canManageUsers')) return '/users'
  return '/vouchers'
}
