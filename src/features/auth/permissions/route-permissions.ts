import type { PermissionRequirement } from './permission-requirement'

export interface RoutePermission {
  path: string
  requirement: PermissionRequirement
  menu?: { label: string }
}

/** Single source for route gates, sidebar visibility and post-login fallback. */
export const ROUTE_PERMISSIONS: readonly RoutePermission[] = [
  { path: '/dashboard', requirement: 'canViewMonthlyHistory', menu: { label: 'Dashboard' } },
  { path: '/users', requirement: 'canManageUsers', menu: { label: 'Usuários' } },
  {
    path: '/partners',
    requirement: {
      any: ['canManageMasterData', 'canReviewStatements', 'canViewPartnerStatementPage'],
    },
    menu: { label: 'Parceiros' },
  },
  { path: '/benefits', requirement: 'canManageMasterData', menu: { label: 'Benefícios' } },
  { path: '/brindes/pj', requirement: 'canManageMasterData', menu: { label: 'Brindes · PJ' } },
  {
    path: '/brindes/casais',
    requirement: 'canManageMasterData',
    menu: { label: 'Brindes · Casais' },
  },
  {
    path: '/brindes/funcionarios',
    requirement: 'canManageMasterData',
    menu: { label: 'Brindes · Funcionários' },
  },
  { path: '/vouchers', requirement: 'canReadQrCodeAndCode', menu: { label: 'Vouchers' } },
  { path: '/verification', requirement: 'canValidateVouchers', menu: { label: 'Verificação' } },
]

export function requirementForPath(path: string): PermissionRequirement | undefined {
  return ROUTE_PERMISSIONS.find((entry) => entry.path === path)?.requirement
}
