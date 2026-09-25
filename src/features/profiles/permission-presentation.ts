import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

export const PERMISSION_PRESENTATION: Record<PermissionFlag, { label: string; channel: 'web' | 'app' | 'both' }> = {
  canReadQrCodeAndCode: { label: 'Ler QR Code e código', channel: 'both' },
  canViewMonthlyHistory: { label: 'Ver histórico mensal', channel: 'both' },
  canViewPartnerStatementPage: { label: 'Ver extrato do parceiro', channel: 'both' },
  canAttachFilesToGav: { label: 'Anexar arquivos para GAV', channel: 'app' },
  canGenerateCorporateGifts: { label: 'Gerar brindes corporativos', channel: 'web' },
  canRegisterManualException: { label: 'Registrar exceção manual', channel: 'app' },
  canValidateVouchers: { label: 'Validar vouchers', channel: 'app' },
  canIssueVouchers: { label: 'Emitir vouchers', channel: 'web' },
  canManageUsers: { label: 'Gerenciar usuários', channel: 'both' },
  canAdjudicateExceptions: { label: 'Julgar exceções', channel: 'web' },
  canReviewStatements: { label: 'Revisar extratos', channel: 'web' },
  canManageMasterData: { label: 'Gerenciar dados mestres', channel: 'web' },
  canViewSecurityEvents: { label: 'Ver eventos de segurança', channel: 'web' },
  canViewAudit: { label: 'Ver trilha de auditoria', channel: 'web' },
  canConfigureCompanySync: { label: 'Configurar sincronização da empresa', channel: 'web' },
  canManageCompanyMembers: { label: 'Gerenciar vínculos de empresa', channel: 'web' },
  canViewCompanyStructure: { label: 'Ver estrutura da empresa', channel: 'web' },
}
