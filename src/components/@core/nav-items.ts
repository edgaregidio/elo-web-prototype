import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  FileSearch,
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

/**
 * Quem pode ler `/parceiros/:id` (PP-101, revisão #88, achado 1 do round 2):
 * exatamente os dois flags que `GET /establishments/:id` aceita no backend
 * (`ESTABLISHMENT_READERS`, `apps/voucher-api/src/identity/establishments.controller.ts`
 * — a classe inteira guarda com `canManageMasterData`, e esse ÚNICO handler
 * troca por `RequireAnyPermission('canManageMasterData', 'canReviewStatements')`).
 * `canViewPartnerStatementPage` SAIU: não está nesse allow-list da API, então
 * mantê-lo aqui só deixava uma conta `PARTNER_ADMIN` (que tem esse flag, e
 * só ele, entre os três) entrar na rota pelo front e cair num 403 da API —
 * pior ainda, sem nenhum outro ponto de entrada no menu/lista desde que
 * "Benefícios" saiu (mesma PR). Esse flag parece existir para uma tela de
 * extrato própria do parceiro que ainda não foi construída; alinhar a API
 * para aceitá-lo aqui é mudança de outro repositório (pagana-catalog-apps),
 * fora do escopo deste PR.
 */
export const PARTNERS_READ: PermissionRequirement = {
  any: ['canManageMasterData', 'canReviewStatements'],
}

/**
 * Quem vê a lista de Parceiros (PP-101, revisão #88, achado 5 do round 3):
 * `GET /establishments` exige `canManageMasterData` no nível da classe na
 * API. O literal se repetia, digitado à mão, em quatro lugares (este menu,
 * o gate da rota em `routes.tsx`, o breadcrumb condicional em
 * `PartnerDetails.tsx` e a busca global) — um rename do gate na API exigiria
 * lembrar de atualizar os quatro, e esquecer um deixava o breadcrumb ou o
 * redirect pós-desativação apontando para uma rota que só redireciona.
 */
export const PARTNERS_LIST: PermissionRequirement = 'canManageMasterData'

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
      // "Benefícios" saiu do menu (PP-101, decisão do dono do produto) e a
      // tela antiga foi removida; os benefícios vivem na aba do parceiro
      // (PP-102). GET /establishments exige canManageMasterData no
      // nível da classe na API — a lista de parceiros segue a mesma regra
      // aqui, em vez do PARTNERS_READ mais amplo que a tela de detalhe usa.
      {
        kind: 'leaf',
        label: 'Parceiros',
        to: '/parceiros',
        icon: Store,
        requirement: PARTNERS_LIST,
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
        label: 'Fila de Extratos',
        to: '/financeiro',
        icon: ClipboardCheck,
        requirement: 'canReviewStatements',
      },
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
      {
        kind: 'leaf',
        label: 'Janelas de fechamento',
        to: '/financeiro/janelas',
        icon: CalendarClock,
        requirement: 'canManageStatementWindows',
      },
    ],
  },
  {
    kind: 'leaf',
    label: 'Estrutura',
    to: '/estrutura',
    icon: Boxes,
    // A mesma flag que `GET /companies` e `GET /companies/{id}/units`
    // exigem (PP-107).
    requirement: 'canViewCompanyStructure',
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
      // PP-108: a mesma guarda da rota — uma fonte só.
      {
        kind: 'leaf',
        label: 'Auditoria',
        to: '/auditoria',
        icon: FileSearch,
        requirement: requirementForPath('/auditoria') ?? { allOf: [] },
      },
      {
        kind: 'leaf',
        label: 'Exceções',
        to: '/excecoes',
        icon: AlertTriangle,
        requirement: requirementForPath('/excecoes') ?? { allOf: [] },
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
