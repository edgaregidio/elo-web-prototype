import type { PermissionRequirement } from './permission-requirement'

export interface RoutePermission {
  path: string
  requirement: PermissionRequirement
  menu?: { label: string }
  /** Login redirect order is independent from sidebar order. */
  landingPriority: number
}

/** Single source for route gates, sidebar visibility and post-login fallback. */
export const ROUTE_PERMISSIONS: readonly RoutePermission[] = [
  {
    path: '/dashboard',
    requirement: 'canViewMonthlyHistory',
    menu: { label: 'Dashboard' },
    landingPriority: 0,
  },
  {
    path: '/users',
    requirement: 'canManageUsers',
    menu: { label: 'Usuários' },
    landingPriority: 3,
  },
  {
    path: '/partners',
    // Só `canManageMasterData`: é o que a API exige em TODA rota de
    // `/establishments`, de onde a lista e o detalhe do parceiro leem. Abrir o
    // menu a quem só revisa extratos levava a uma tela de erro (403).
    requirement: 'canManageMasterData',
    menu: { label: 'Parceiros' },
    landingPriority: 2,
  },
  {
    path: '/benefits',
    requirement: 'canManageMasterData',
    menu: { label: 'Benefícios' },
    landingPriority: 5,
  },
  {
    path: '/beneficiaries',
    requirement: 'canManageMasterData',
    menu: { label: 'Beneficiários' },
    landingPriority: 6,
  },
  {
    path: '/vouchers',
    requirement: { any: ['canReadQrCodeAndCode', 'canIssueVouchers'] },
    menu: { label: 'Vouchers' },
    landingPriority: 4,
  },
  {
    path: '/verification',
    requirement: 'canValidateVouchers',
    menu: { label: 'Verificação' },
    landingPriority: 1,
  },
]

export function requirementForPath(path: string): PermissionRequirement | undefined {
  return ROUTE_PERMISSIONS.find((entry) => entry.path === path)?.requirement
}

export function getFirstAllowedRoute(can: (requirement: PermissionRequirement) => boolean): string {
  return (
    [...ROUTE_PERMISSIONS]
      .sort((a, b) => a.landingPriority - b.landingPriority)
      .find((entry) => can(entry.requirement))?.path ?? '/no-access'
  )
}
