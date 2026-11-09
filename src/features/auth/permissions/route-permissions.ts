import { BENEFICIARY_LIST_PRESETS } from '../../beneficiaries/components/beneficiary-list-presets'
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
    path: '/relatorios',
    requirement: 'canViewMonthlyHistory',
    menu: { label: 'Relatórios' },
    landingPriority: 0,
  },
  {
    path: '/usuarios',
    requirement: 'canManageUsers',
    menu: { label: 'Usuários' },
    landingPriority: 3,
  },
  {
    path: '/solicitacoes',
    // `canManageUsers` é a flag com que a API lista e cancela os pedidos: quem
    // pede precisa acompanhar e cancelar o próprio pedido aqui.
    // `canApproveGrantRequests` libera só os botões de aprovar/recusar, na
    // própria tela.
    requirement: 'canManageUsers',
    menu: { label: 'Solicitações' },
    landingPriority: 7,
  },
  {
    path: '/parceiros',
    // As duas flags que a API aceita nas LEITURAS de `/establishments`, de onde
    // a lista e o detalhe do parceiro leem: `canManageMasterData` (cadastro) e
    // `canReviewStatements` (a mesa de extratos trabalha a partir da página do
    // parceiro). `canViewPartnerStatementPage` NÃO entra: é flag de parceiro, e
    // a API de estabelecimentos não a aceita (abrir a rota levaria a um 403).
    requirement: { any: ['canManageMasterData', 'canReviewStatements'] },
    menu: { label: 'Parceiros' },
    landingPriority: 2,
  },
  {
    path: '/parceiros/beneficios',
    requirement: 'canManageMasterData',
    menu: { label: 'Benefícios' },
    landingPriority: 5,
  },
  {
    path: BENEFICIARY_LIST_PRESETS.pj.path,
    requirement: 'canManageMasterData',
    menu: { label: 'Brindes · PJ' },
    landingPriority: 6,
  },
  {
    path: BENEFICIARY_LIST_PRESETS.casais.path,
    requirement: 'canManageMasterData',
    menu: { label: 'Brindes · Casais' },
    landingPriority: 6,
  },
  {
    path: BENEFICIARY_LIST_PRESETS.funcionarios.path,
    requirement: 'canManageMasterData',
    menu: { label: 'Brindes · Funcionários' },
    landingPriority: 6,
  },
  {
    path: '/vouchers',
    // A flag de `GET /vouchers` na API. `canIssueVouchers` sozinha abre só a
    // emissão (POST, PDF, e-mail), não a lista: com ela no gate, uma conta
    // que só emite via concessão avulsa veria o menu e levaria 403 na tela.
    requirement: 'canReadQrCodeAndCode',
    menu: { label: 'Vouchers' },
    landingPriority: 4,
  },
  {
    path: '/consultar',
    requirement: 'canValidateVouchers',
    menu: { label: 'Verificação' },
    landingPriority: 1,
  },
  {
    path: '/financeiro/detalhado',
    // A mesma flag que a API exige para o `sumCents` da listagem e para o
    // export (PP-71): abrir a tela sem ela daria lista sem total e 403 no export.
    requirement: 'canViewDetailedStatement',
    menu: { label: 'Extrato Detalhado' },
    landingPriority: 8,
  },
  {
    path: '/financeiro/fechamento',
    // Mesma flag que a rota de lote da API exige (PP-73).
    requirement: 'canReviewStatements',
    menu: { label: 'Fechamento Mensal' },
    landingPriority: 9,
  },
  {
    path: '/estrutura',
    // A mesma flag que `GET /companies` e `GET /companies/{id}/units`
    // exigem (PP-107).
    requirement: 'canViewCompanyStructure',
    menu: { label: 'Estrutura' },
    landingPriority: 10,
  },
  {
    path: '/auditoria',
    // Sem as duas, a rota não abre — a página decide qual aba mostrar
    // quando só uma das duas flags está presente (PP-108).
    requirement: { any: ['canViewAudit', 'canViewSecurityEvents'] },
    menu: { label: 'Auditoria' },
    landingPriority: 11,
  },
  {
    path: '/excecoes',
    // O mesmo par que a API aceita em `GET /exceptions` (RequireAnyPermission).
    requirement: { any: ['canRegisterManualException', 'canAdjudicateExceptions'] },
    menu: { label: 'Exceções' },
    landingPriority: 12,
  },
  {
    path: '/financeiro/janelas',
    // A flag de todas as rotas de `/statement-windows` (PP-138).
    requirement: 'canManageStatementWindows',
    menu: { label: 'Janelas de fechamento' },
    landingPriority: 13,
  },
  // PP-345 — sincronização com o TSE: o recorte global (PP-235) e a política
  // por empresa/unidade no mesmo lugar. Abre para quem pode UM dos dois, cada
  // seção editável só com a sua permissão. O recorte exige o que a API exige
  // em toda rota de `/sync-config`: superadmin Pagana COM a flag (403 sem uma
  // delas). A política exige o que `PUT /companies/{id}/sync-policy` exige,
  // mais a leitura da estrutura de onde a seção lista as empresas.
  {
    path: '/sync-config',
    requirement: {
      anyOf: [
        { allOf: [{ pagana: true }, 'canManageGlobalSyncConfig'] },
        // A política sem a leitura da estrutura não teria o que mostrar: a
        // lista de empresas é `GET /companies` (`canViewCompanyStructure`).
        { allOf: ['canConfigureCompanySync', 'canViewCompanyStructure'] },
      ],
    },
    menu: { label: 'Sincronização com o TSE' },
    landingPriority: 10,
  },
]

export function requirementForPath(path: string): PermissionRequirement | undefined {
  return ROUTE_PERMISSIONS.find((entry) => entry.path === path)?.requirement
}
