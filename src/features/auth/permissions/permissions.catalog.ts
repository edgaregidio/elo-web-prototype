/**
 * Compile-time vocabulary only: the LEGACY flags that routes, menus and
 * `<Can>` name (ADR-0034 keeps them until E1/PP-478). Labels, scope, channel,
 * category and money exposure are served by `GET /permissions`; duplicating
 * them here drifts. The v2 `modelo.ação` keys are not here on purpose: no
 * account holds one before PP-474/475, and every screen that LISTS
 * permissions reads the API catalogue (`permission-catalog.ts`), so a name
 * missing from this list is still shown, never dropped (PP-473).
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
  // PP-465: os dois atos de senha sobre OUTRA conta, separados de canManageUsers.
  'canSetUserPasswords',
  'canRequirePasswordChange',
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
  // cancelar voucher avulso (PP-131/PP-448): sem reemissão — trocar é
  // `POST /vouchers` com `replaceVoucherId`.
  'canCancelVouchers',
  // central que lê o extrato do tenant inteiro em payouts/aging (PP-759):
  // reservada ao superadmin Pagana, concedida conta a conta.
  'canViewTenantWideStatements',
  // janelas de fechamento dos parceiros (PP-138/PP-68): Administrativo, Financeiro
  // e Central GAV; sem valor monetário.
  'canManageStatementWindows',
] as const

export type PermissionFlag = (typeof PERMISSION_FLAGS)[number]
