export type PermissionFlag =
  // partner-scoped
  | 'canReadQrCodeAndCode'
  | 'canViewMonthlyHistory'
  | 'canViewPartnerStatementPage'
  | 'canAttachFilesToGav'
  | 'canGenerateCorporateGifts'
  | 'canRegisterManualException'
  | 'canValidateVouchers'
  | 'canIssueVouchers'
  | 'canManageUsers'
  // gav-only
  | 'canAdjudicateExceptions'
  | 'canReviewStatements'
  | 'canManageMasterData'
  | 'canViewSecurityEvents'
  | 'canViewAudit'
  // estrutura (empresas, unidades e vínculos) — sem rota na web ainda
  | 'canConfigureCompanySync'
  | 'canManageCompanyMembers'
  | 'canViewCompanyStructure'

export interface PermissionFlagDefinition {
  readonly scope: 'gav' | 'partner'
  readonly exposesMonetaryTotals: boolean
  readonly description: string
}

export const PERMISSION_CATALOG: Record<PermissionFlag, PermissionFlagDefinition> = {
  canReadQrCodeAndCode: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description: 'Read a voucher by scanning its QR code or typing its code.',
  },
  canViewMonthlyHistory: {
    scope: 'partner',
    exposesMonetaryTotals: true,
    description:
      'View the establishment’s month-by-month validation history, including monthly totals.',
  },
  canViewPartnerStatementPage: {
    scope: 'partner',
    exposesMonetaryTotals: true,
    description: 'Open the partner statement page, which shows the total amount due for a period.',
  },
  canAttachFilesToGav: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description: 'Attach supporting documents to a submission destined for GAV central.',
  },
  canGenerateCorporateGifts: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description: 'Issue corporate gift vouchers. An issuance capability, not a totals view.',
  },
  canRegisterManualException: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description: 'Record a manual exception when a voucher cannot be validated normally.',
  },
  canValidateVouchers: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description: 'Validate and consume a voucher at the point of service.',
  },
  canIssueVouchers: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description:
      'Issue vouchers against an issuance authorization. Partner-scoped (D11) so an establishment can issue for itself.',
  },
  canManageUsers: {
    scope: 'partner',
    exposesMonetaryTotals: false,
    description:
      'Create, update and deactivate operator accounts. Partner-scoped (D11) so an establishment administers its own staff.',
  },
  canAdjudicateExceptions: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description: 'Approve or reject manual exceptions raised by partners.',
  },
  canReviewStatements: {
    scope: 'gav',
    exposesMonetaryTotals: true,
    description:
      'Drive a submitted monthly statement through review — start review, approve, reject, mark paid.',
  },
  canManageMasterData: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description: 'Create and maintain establishments, benefits and beneficiaries.',
  },
  canViewSecurityEvents: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description: 'Read the security event trail (signature failures, replays, expired attempts).',
  },
  canViewAudit: {
    scope: 'gav',
    exposesMonetaryTotals: true,
    description: 'Read the append-only audit log.',
  },
  canConfigureCompanySync: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description: 'Set the sync policy of a company or a business unit (PUT .../sync-policy).',
  },
  canManageCompanyMembers: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description:
      'Link and unlink accounts to companies and business units (PUT/DELETE /users/{id}/memberships/{companyId}).',
  },
  canViewCompanyStructure: {
    scope: 'gav',
    exposesMonetaryTotals: false,
    description:
      'Read companies, their business units and the pending-structure queue (GET /companies, GET /companies/{id}/units, GET /structure/pending).',
  },
}

export const PERMISSION_FLAGS = Object.keys(PERMISSION_CATALOG) as PermissionFlag[]
