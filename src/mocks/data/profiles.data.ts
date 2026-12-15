import type { PermissionProfile } from '../../features/profiles/types/profile.types'
import { API_PERMISSION_CATALOG } from '../../test/permission-catalog.fixture'

// Inclui tanto as chaves v2 quanto as 27 chaves legadas `can*` que o front usa
// em `NAV_ITEMS` e `ROUTE_PERMISSIONS` para liberar todas as telas do portal.
export const ALL_ACTIVE_PERMISSIONS: string[] = API_PERMISSION_CATALOG.map((p) => p.name)

export const FINANCE_PERMISSIONS: string[] = [
  'dashboard.view',
  'voucher.view',
  'voucher.viewTotals',
  'voucher.export',
  'statement.view',
  'statement.export',
  'statement.review',
  'statement.markPaid',
  'statement.manageWindows',
  'statement.viewTenantWide',
  'partnerAccount.view',
  'partnerAccount.export',
  'partnerAccount.adjust',
  'exception.view',
  'exception.adjudicate',
  'establishment.view',
  'company.view',
  // Legadas usadas nos menus e guardas de rota
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canReviewStatements',
  'canViewDetailedStatement',
  'canManageStatementWindows',
  'canViewTenantWideStatements',
  'canAdjudicateExceptions',
  'canViewCompanyStructure',
]

export const PARTNER_MANAGER_PERMISSIONS: string[] = [
  'dashboard.view',
  'voucher.view',
  'voucher.viewTotals',
  'validation.consume',
  'validation.consumeByCode',
  'statement.view',
  'statement.attach',
  'statement.export',
  'partnerAccount.view',
  'partnerAccount.export',
  'exception.view',
  'exception.create',
  'user.view',
  'user.create',
  'user.update',
  'user.deactivate',
  'user.resetPassword',
  'user.requirePasswordChange',
  // Legadas usadas na área do parceiro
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

export const PARTNER_OPERATOR_PERMISSIONS: string[] = [
  'voucher.view',
  'validation.consume',
  'validation.consumeByCode',
  'exception.view',
  'exception.create',
  // Legadas
  'canReadQrCodeAndCode',
  'canValidateVouchers',
  'canConsumeByCode',
  'canRegisterManualException',
]

export const INITIAL_PROFILES: PermissionProfile[] = [
  {
    id: 'prof-admin-gav',
    name: 'ADMIN_GAV',
    label: 'Administrador GAV',
    description: 'Acesso completo a todas as operações da central GAV e gestão do sistema.',
    kind: 'gav',
    immutable: true,
    permissions: ALL_ACTIVE_PERMISSIONS,
    restricted: true,
    userCount: 2,
  },
  {
    id: 'prof-financeiro',
    name: 'FINANCEIRO_GAV',
    label: 'Analista Financeiro',
    description: 'Revisão de extratos, pagamentos, conta corrente de parceiros e relatórios.',
    kind: 'gav',
    immutable: false,
    permissions: FINANCE_PERMISSIONS,
    restricted: false,
    userCount: 1,
  },
  {
    id: 'prof-parceiro-gestor',
    name: 'PARCEIRO_GESTOR',
    label: 'Gestor do Parceiro',
    description: 'Validação de vouchers, envio de notas fiscais, extratos e gestão da equipe local.',
    kind: 'partner',
    immutable: true,
    permissions: PARTNER_MANAGER_PERMISSIONS,
    restricted: false,
    userCount: 2,
  },
  {
    id: 'prof-parceiro-operador',
    name: 'PARCEIRO_OPERADOR',
    label: 'Operador de Caixa',
    description: 'Leitura e baixa de vouchers no atendimento ao cliente.',
    kind: 'partner',
    immutable: false,
    permissions: PARTNER_OPERATOR_PERMISSIONS,
    restricted: false,
    userCount: 2,
  },
]
