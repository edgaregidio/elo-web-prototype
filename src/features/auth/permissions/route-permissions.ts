import type { PermissionRequirement } from './permission-requirement'

export interface RoutePermission {
  path: string
  /** Absent: any authenticated user may open the route. */
  requirement?: PermissionRequirement
  menu?: { label: string }
}

/** Route gates by path, mirroring `routes.tsx` and the menu in `nav-items.ts`. */
export const ROUTE_PERMISSIONS: readonly RoutePermission[] = [
  { path: '/', menu: { label: 'Início' } },
  { path: '/vouchers', requirement: 'canReadQrCodeAndCode', menu: { label: 'Vouchers' } },
  { path: '/consultar', requirement: 'canValidateVouchers', menu: { label: 'Consultar' } },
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
  {
    path: '/parceiros',
    requirement: {
      any: ['canManageMasterData', 'canReviewStatements', 'canViewPartnerStatementPage'],
    },
    menu: { label: 'Parceiros' },
  },
  {
    path: '/parceiros/beneficios',
    requirement: 'canManageMasterData',
    menu: { label: 'Benefícios' },
  },
  { path: '/relatorios', requirement: 'canViewMonthlyHistory', menu: { label: 'Relatórios' } },
  { path: '/usuarios', requirement: 'canManageUsers', menu: { label: 'Usuários' } },
]

export function requirementForPath(path: string): PermissionRequirement | undefined {
  return ROUTE_PERMISSIONS.find((entry) => entry.path === path)?.requirement
}
