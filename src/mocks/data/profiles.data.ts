import type { PermissionProfile } from '../../features/profiles/types/profile.types'
import { API_PERMISSION_CATALOG } from '../../test/permission-catalog.fixture'

// Inclui tanto as chaves v2 quanto as 27 chaves legadas `can*` que o front usa
// em `NAV_ITEMS` e `ROUTE_PERMISSIONS` para liberar todas as telas do portal.
export const ALL_ACTIVE_PERMISSIONS: string[] = API_PERMISSION_CATALOG.map((p) => p.name)

// Perfil Administrativo (Central GAV) — espelho do perfil de produção (23 permissões).
// Deixa de fora propositalmente algumas permissões de validação/TSE/vínculos para
// permitir testar concessões adicionais em "Adicionar permissão".
export const ADMIN_GAV_PROFILE_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canGenerateCorporateGifts',
  'canIssueVouchers',
  'canViewDetailedStatement',
  'canCancelVouchers',
  'canRegisterManualException',
  'canAdjudicateExceptions',
  'canViewPartnerStatementPage',
  'canReviewStatements',
  'canManageStatementWindows',
  'canViewMonthlyHistory',
  'canManageMasterData',
  'canViewCompanyStructure',
  'canManageUsers',
  'canSetUserPasswords',
  'canRequirePasswordChange',
  'canViewAudit',
  'canViewSecurityEvents',
  'canApproveGrantRequests',
  'canViewTenantWideStatements',
]

// Supervisor de sala (cópia Administrativo)
export const SUPERVISOR_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canGenerateCorporateGifts',
  'canIssueVouchers',
  'canViewDetailedStatement',
  'canCancelVouchers',
  'canRegisterManualException',
  'canAdjudicateExceptions',
  'canViewPartnerStatementPage',
  'canReviewStatements',
  'canViewMonthlyHistory',
  'canManageMasterData',
  'canViewCompanyStructure',
  'canManageUsers',
  'canSetUserPasswords',
  'canRequirePasswordChange',
  'canViewAudit',
  'canViewSecurityEvents',
]

// Analista — Equipe de sala (cópia Operacional)
export const ANALISTA_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canGenerateCorporateGifts',
  'canIssueVouchers',
  'canViewDetailedStatement',
  'canRegisterManualException',
  'canViewMonthlyHistory',
  'canViewCompanyStructure',
]

// Operacional Administrativo — Emite vouchers sem acessar totais financeiros
export const OPERACIONAL_ADM_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canGenerateCorporateGifts',
  'canIssueVouchers',
  'canRegisterManualException',
  'canManageMasterData',
  'canViewCompanyStructure',
]

// Financeiro — Cuida de extratos e revisão de notas fiscais
export const FINANCE_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canViewPartnerStatementPage',
  'canReviewStatements',
  'canViewDetailedStatement',
  'canManageStatementWindows',
  'canAdjudicateExceptions',
  'canViewCompanyStructure',
]

// Assistente de contratos — Equipe de sala (cópia Operacional)
export const ASSISTENTE_CONTRATOS_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canIssueVouchers',
  'canGenerateCorporateGifts',
  'canRegisterManualException',
]

// Administrador do Parceiro — Administra a operação do próprio estabelecimento
export const PARTNER_MANAGER_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canViewPartnerStatementPage',
  'canAttachFilesToGav',
  'canValidateVouchers',
  'canConsumeByCode',
  'canRegisterManualException',
  'canManageUsers',
  'canSetUserPasswords',
  'canRequirePasswordChange',
]

// Operador de Balcão — Atende no balcão: valida vales, consulta código e QR e registra exceções
export const PARTNER_OPERATOR_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canValidateVouchers',
  'canConsumeByCode',
  'canRegisterManualException',
]

// FINANCEIRO DO PARCEIRO — Acesso a extratos, resumos e fechamento
export const PARTNER_FINANCE_PERMISSIONS: string[] = [
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canViewPartnerStatementPage',
  'canAttachFilesToGav',
]

export const INITIAL_PROFILES: PermissionProfile[] = [
  {
    id: 'prof-admin-gav',
    name: 'ADMINISTRATIVO',
    label: 'Administrativo',
    description: 'Administra a operação central da GAV.',
    kind: 'gav',
    immutable: false,
    permissions: ADMIN_GAV_PROFILE_PERMISSIONS,
    restricted: false,
    userCount: 2,
  },
  {
    id: 'prof-analista',
    name: 'ANALISTA',
    label: 'Analista',
    description: 'Equipe de sala (cópia Operacional)',
    kind: 'gav',
    immutable: false,
    permissions: ANALISTA_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-assistente-contratos',
    name: 'ASSISTENTE_CONTRATOS',
    label: 'Assistente de contratos',
    description: 'Equipe de sala (cópia Operacional)',
    kind: 'gav',
    immutable: false,
    permissions: ASSISTENTE_CONTRATOS_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-financeiro',
    name: 'FINANCEIRO',
    label: 'Financeiro',
    description: 'Cuida de extratos e revisão de notas fiscais.',
    kind: 'gav',
    immutable: false,
    permissions: FINANCE_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-parceiro-financeiro',
    name: 'FINANCEIRO_DO_PARCEIRO',
    label: 'FINANCEIRO DO PARCEIRO',
    description: 'Financeiro, tendo acesso a extratos, resumos e fechamento.',
    kind: 'partner',
    immutable: true,
    permissions: PARTNER_FINANCE_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-operacional-adm',
    name: 'OPERACIONAL_ADMINISTRATIVO',
    label: 'Operacional Administrativo',
    description: 'Emite vouchers sem acessar totais financeiros.',
    kind: 'gav',
    immutable: false,
    permissions: OPERACIONAL_ADM_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-parceiro-gestor',
    name: 'ADMINISTRADOR_PARCEIRO',
    label: 'Administrador do Parceiro',
    description:
      'Administra a operação do próprio estabelecimento: usuários, vales, extratos e exceções.',
    kind: 'partner',
    immutable: true,
    permissions: PARTNER_MANAGER_PERMISSIONS,
    restricted: false,
    userCount: 2,
  },
  {
    id: 'prof-parceiro-operador',
    name: 'OPERADOR_BALCAO',
    label: 'Operador de Balcão',
    description:
      'Atende no balcão: valida vales, consulta código e QR e registra exceções manuais. Não vê totais financeiros.',
    kind: 'partner',
    immutable: true,
    permissions: PARTNER_OPERATOR_PERMISSIONS,
    restricted: false,
    userCount: 2,
  },
  {
    id: 'prof-supervisor',
    name: 'SUPERVISOR',
    label: 'Supervisor',
    description: 'Supervisor de sala (cópia Administrativo)',
    kind: 'gav',
    immutable: false,
    permissions: SUPERVISOR_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
]
