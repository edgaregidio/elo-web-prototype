import {
  BadgeCheck,
  BarChart3,
  Building2,
  Gift,
  Heart,
  Home,
  Settings,
  ShieldCheck,
  Store,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'

export interface NavLeaf {
  kind: 'leaf'
  label: string
  to: string
  icon: LucideIcon
  requirement?: PermissionRequirement
}

export interface NavGroup {
  kind: 'group'
  label: string
  icon: LucideIcon
  children: readonly NavLeaf[]
}

export type NavEntry = NavLeaf | NavGroup

export const PARTNERS_READ: PermissionRequirement = {
  any: ['canManageMasterData', 'canReviewStatements', 'canViewPartnerStatementPage'],
}

export const NAV_ITEMS: readonly NavEntry[] = [
  { kind: 'leaf', label: 'Início', to: '/', icon: Home },
  {
    kind: 'group',
    label: 'Vouchers',
    icon: Ticket,
    children: [
      {
        kind: 'leaf',
        label: 'Vouchers',
        to: '/vouchers',
        icon: Ticket,
        requirement: 'canReadQrCodeAndCode',
      },
      {
        kind: 'leaf',
        label: 'Consultar',
        to: '/consultar',
        icon: ShieldCheck,
        requirement: 'canValidateVouchers',
      },
    ],
  },
  {
    kind: 'group',
    label: 'Brindes',
    icon: Gift,
    children: [
      {
        kind: 'leaf',
        label: 'PJ',
        to: '/brindes/pj',
        icon: Building2,
        requirement: 'canManageMasterData',
      },
      {
        kind: 'leaf',
        label: 'Casais',
        to: '/brindes/casais',
        icon: Heart,
        requirement: 'canManageMasterData',
      },
      {
        kind: 'leaf',
        label: 'Funcionários',
        to: '/brindes/funcionarios',
        icon: BadgeCheck,
        requirement: 'canManageMasterData',
      },
    ],
  },
  {
    kind: 'group',
    label: 'Parceiros',
    icon: Store,
    children: [
      // "Benefícios" saiu do menu (PP-101, decisão do dono do produto): a
      // tela ainda existe (src/pages/Benefits.tsx, PP-102 remove) mas não é
      // mais roteada. GET /establishments exige canManageMasterData no
      // nível da classe na API — a lista de parceiros segue a mesma regra
      // aqui, em vez do PARTNERS_READ mais amplo que a tela de detalhe usa.
      {
        kind: 'leaf',
        label: 'Parceiros',
        to: '/parceiros',
        icon: Store,
        requirement: 'canManageMasterData',
      },
    ],
  },
  {
    kind: 'leaf',
    label: 'Relatórios',
    to: '/relatorios',
    icon: BarChart3,
    requirement: 'canViewMonthlyHistory',
  },
  {
    kind: 'group',
    label: 'Administração',
    icon: Settings,
    children: [
      {
        kind: 'leaf',
        label: 'Usuários',
        to: '/usuarios',
        icon: Users,
        requirement: 'canManageUsers',
      },
    ],
  },
]

export function visibleNav(can: (r: PermissionRequirement) => boolean): NavEntry[] {
  const entries: NavEntry[] = []
  for (const entry of NAV_ITEMS) {
    if (entry.kind === 'leaf') {
      if (!entry.requirement || can(entry.requirement)) entries.push(entry)
      continue
    }
    const children = entry.children.filter((child) => !child.requirement || can(child.requirement))
    if (children.length > 0) entries.push({ ...entry, children })
  }
  return entries
}
