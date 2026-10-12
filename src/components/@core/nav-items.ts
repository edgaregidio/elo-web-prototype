import {
  BadgeCheck,
  BarChart3,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  Gift,
  Heart,
  Home,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Ticket,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'
import { requirementForPath } from '../../features/auth/permissions/route-permissions'

export interface NavLeaf {
  kind: 'leaf'
  label: string
  to: string
  icon: LucideIcon
  requirement?: PermissionRequirement
  /**
   * Só para conta central (sem estabelecimento). Para flags compartilhadas
   * com parceiro (ex.: `canManageUsers`) que abrem uma tela só fazem sentido
   * do lado central — a lista viria sempre vazia para um parceiro.
   */
  centralOnly?: boolean
}

export interface NavGroup {
  kind: 'group'
  label: string
  icon: LucideIcon
  children: readonly NavLeaf[]
}

export type NavEntry = NavLeaf | NavGroup

// As duas flags que `EstablishmentsController` aceita nas leituras de
// `/establishments`, de onde `Partners`/`PartnerDetails` leem.
// `canViewPartnerStatementPage` NÃO entra: é flag de parceiro, e a API de
// estabelecimentos não a aceita — abrir a rota levaria a um 403.
export const PARTNERS_READ: PermissionRequirement = {
  any: ['canManageMasterData', 'canReviewStatements'],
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
      {
        kind: 'leaf',
        label: 'Parceiros',
        to: '/parceiros',
        icon: Store,
        requirement: PARTNERS_READ,
      },
      {
        kind: 'leaf',
        label: 'Benefícios',
        to: '/parceiros/beneficios',
        icon: Gift,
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
    label: 'Financeiro',
    icon: ScrollText,
    children: [
      {
        kind: 'leaf',
        label: 'Extrato Detalhado',
        to: '/financeiro/detalhado',
        icon: ScrollText,
        requirement: 'canViewDetailedStatement',
      },
      {
        kind: 'leaf',
        label: 'Fechamento Mensal',
        to: '/financeiro/fechamento',
        icon: CalendarCheck,
        requirement: 'canReviewStatements',
      },
    ],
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
      {
        kind: 'leaf',
        label: 'Solicitações',
        to: '/solicitacoes',
        icon: ClipboardCheck,
        requirement: 'canManageUsers',
        // Para quem é de um estabelecimento a lista viria sempre vazia.
        centralOnly: true,
      },
      {
        kind: 'leaf',
        label: 'Perfis',
        to: '/perfis',
        icon: UserCog,
        requirement: { pagana: true },
      },
      // PP-345: recorte global e política no mesmo item, com o mesmo
      // requisito (`anyOf`) da guarda da rota — uma fonte só.
      {
        kind: 'leaf',
        label: 'Sincronização com o TSE',
        to: '/sync-config',
        icon: SlidersHorizontal,
        // `allOf: []` nunca libera: sem a entrada na tabela, o item some em
        // vez de aparecer sem portão.
        requirement: requirementForPath('/sync-config') ?? { allOf: [] },
      },
      // PP-344: superadmin Pagana COM a flag, como a guarda da rota e a API.
      {
        kind: 'leaf',
        label: 'Reenviar do TSE',
        to: '/sincronizacao/reenviar-tse',
        icon: RefreshCw,
        requirement: { allOf: [{ pagana: true }, 'canReplayTseRecords'] },
      },
    ],
  },
]

export function visibleNav(
  can: (r: PermissionRequirement) => boolean,
  isCentral = false,
): NavEntry[] {
  const allowed = (leaf: NavLeaf) =>
    (!leaf.requirement || can(leaf.requirement)) && (!leaf.centralOnly || isCentral)
  const entries: NavEntry[] = []
  for (const entry of NAV_ITEMS) {
    if (entry.kind === 'leaf') {
      if (allowed(entry)) entries.push(entry)
      continue
    }
    const children = entry.children.filter(allowed)
    if (children.length > 0) entries.push({ ...entry, children })
  }
  return entries
}
