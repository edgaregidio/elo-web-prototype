/**
 * Rótulos pt-BR das flags LEGADAS (`canXxx`) — e só isso.
 *
 * A API serve, por permissão, `description`, `category` e `channel`
 * (`GET /permissions`); nas chaves v2 o `description` já é o rótulo pt-BR do
 * ADR-0034 (Anexo B). Nas legadas ele é uma frase em inglês, e a API não serve
 * rótulo: estes nomes curtos são o que a tela mostra enquanto as legadas forem
 * o vocabulário concedível (até o PP-474). Canal, descrição e "mostra totais"
 * NÃO moram aqui (era a cópia de `permission-presentation.ts` que derivava da
 * API: 22 flags aqui × 24 lá).
 *
 * Parcial de propósito (`Record<string, string>`): uma flag nova na API sem
 * rótulo aqui aparece com o rótulo da v2 principal do `replacedBy` ou, sem
 * ele, com o próprio código — nunca some, e nunca com o `description` inglês.
 * `permission-catalog.test.ts` cobra um rótulo para cada `PERMISSION_FLAGS`. Este arquivo morre
 * com as legadas no E1/PP-478.
 */
export const LEGACY_PERMISSION_LABELS: Readonly<Record<string, string>> = {
  canReadQrCodeAndCode: 'Ler QR Code e código',
  canViewMonthlyHistory: 'Ver histórico mensal',
  canViewPartnerStatementPage: 'Ver extrato do parceiro',
  canAttachFilesToGav: 'Anexar arquivos para GAV',
  canGenerateCorporateGifts: 'Gerar brindes corporativos',
  canRegisterManualException: 'Registrar exceção manual',
  canValidateVouchers: 'Validar vouchers',
  canConsumeByCode: 'Dar baixa por código',
  canIssueVouchers: 'Emitir vouchers',
  canManageUsers: 'Gerenciar usuários',
  canSetUserPasswords: 'Definir senha de outros usuários',
  canRequirePasswordChange: 'Exigir troca de senha',
  canApproveGrantRequests: 'Aprovar solicitações de permissão',
  canAdjudicateExceptions: 'Julgar exceções',
  canReviewStatements: 'Revisar extratos',
  canManageMasterData: 'Gerenciar dados mestres',
  canViewSecurityEvents: 'Ver eventos de segurança',
  canViewAudit: 'Ver trilha de auditoria',
  canConfigureCompanySync: 'Configurar sincronização da empresa',
  canManageCompanyMembers: 'Gerenciar vínculos de empresa',
  canViewCompanyStructure: 'Ver estrutura da empresa',
  canManageGlobalSyncConfig: 'Gerenciar a sincronização global',
  canViewDetailedStatement: 'Ver extrato detalhado',
  canReplayTseRecords: 'Reenviar registros do TSE',
  canCancelVouchers: 'Cancelar vouchers',
  canViewTenantWideStatements: 'Ver o extrato do tenant inteiro',
  canManageStatementWindows: 'Gerenciar janelas de extrato',
}
