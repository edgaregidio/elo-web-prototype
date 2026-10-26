/**
 * Compile-time vocabulary only. Labels, scope, channel and money exposure are
 * served by `GET /permissions`; duplicating those policy details here drifts.
 */
export const PERMISSION_FLAGS = [
  'canReadQrCodeAndCode',
  'canViewMonthlyHistory',
  'canViewPartnerStatementPage',
  'canAttachFilesToGav',
  'canGenerateCorporateGifts',
  'canRegisterManualException',
  'canValidateVouchers',
  // baixa por código digitado (PP-590/PP-593); sem ela só o QR dá baixa.
  'canConsumeByCode',
  'canIssueVouchers',
  'canManageUsers',
  'canApproveGrantRequests',
  'canAdjudicateExceptions',
  'canReviewStatements',
  'canManageMasterData',
  'canViewSecurityEvents',
  'canViewAudit',
  'canConfigureCompanySync',
  'canManageCompanyMembers',
  'canViewCompanyStructure',
  'canManageGlobalSyncConfig',
  // extrato detalhado (PP-71): Administrativo e Financeiro; expõe valor por linha e total.
  'canViewDetailedStatement',
  // reenviar do TSE por chave (PP-344): reservada ao superadmin Pagana; a API
  // exige também `pagana`.
  'canReplayTseRecords',
  // central que lê o extrato do tenant inteiro em payouts/aging (PP-759):
  // reservada ao superadmin Pagana, concedida conta a conta.
  'canViewTenantWideStatements',
  // janelas de fechamento dos parceiros (PP-138/PP-68): Administrativo, Financeiro
  // e Central GAV; sem valor monetário.
  'canManageStatementWindows',
] as const

export type PermissionFlag = (typeof PERMISSION_FLAGS)[number]
