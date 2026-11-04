import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

export type PermissionChannel = 'web' | 'app' | 'both'

export const PERMISSION_CHANNEL_LABEL: Record<PermissionChannel, string> = {
  app: 'Aplicativo',
  web: 'Portal web',
  both: 'Aplicativo e portal web',
}

export const PERMISSION_PRESENTATION: Record<
  PermissionFlag,
  { label: string; description: string; channel: PermissionChannel }
> = {
  canReadQrCodeAndCode: {
    label: 'Ler QR Code e código',
    description: 'Permite consultar vouchers por QR Code ou código.',
    channel: 'both',
  },
  canViewMonthlyHistory: {
    label: 'Ver histórico mensal',
    description: 'Permite consultar o histórico mensal de vouchers.',
    channel: 'both',
  },
  canViewPartnerStatementPage: {
    label: 'Ver extrato do parceiro',
    description: 'Permite consultar o extrato do parceiro.',
    channel: 'both',
  },
  canAttachFilesToGav: {
    label: 'Anexar arquivos para GAV',
    description: 'Permite enviar anexos para análise da GAV.',
    channel: 'app',
  },
  canGenerateCorporateGifts: {
    label: 'Gerar brindes corporativos',
    description: 'Permite criar brindes corporativos.',
    channel: 'web',
  },
  canRegisterManualException: {
    label: 'Registrar exceção manual',
    description: 'Permite registrar exceções manualmente.',
    channel: 'app',
  },
  canValidateVouchers: {
    label: 'Validar vouchers',
    description: 'Permite validar vouchers no atendimento.',
    channel: 'app',
  },
  canConsumeByCode: {
    label: 'Dar baixa por código',
    description: 'Permite dar baixa em vouchers digitando o código, sem ler o QR Code.',
    channel: 'both',
  },
  canIssueVouchers: {
    label: 'Emitir vouchers',
    description: 'Permite emitir vouchers para beneficiários.',
    channel: 'web',
  },
  canManageUsers: {
    label: 'Gerenciar usuários',
    description: 'Permite criar, editar e desativar usuários.',
    channel: 'both',
  },
  canApproveGrantRequests: {
    label: 'Aprovar solicitações de permissão',
    description: 'Permite aprovar ou recusar pedidos de permissão temporária da central.',
    channel: 'web',
  },
  canAdjudicateExceptions: {
    label: 'Julgar exceções',
    description: 'Permite analisar e decidir solicitações de exceção.',
    channel: 'web',
  },
  canReviewStatements: {
    label: 'Revisar extratos',
    description: 'Permite revisar os extratos do parceiro.',
    channel: 'web',
  },
  canManageMasterData: {
    label: 'Gerenciar dados mestres',
    description: 'Permite gerenciar cadastros e configurações centrais.',
    channel: 'web',
  },
  canViewSecurityEvents: {
    label: 'Ver eventos de segurança',
    description: 'Permite consultar eventos de segurança.',
    channel: 'web',
  },
  canViewAudit: {
    label: 'Ver trilha de auditoria',
    description: 'Permite consultar a trilha de auditoria.',
    channel: 'web',
  },
  canConfigureCompanySync: {
    label: 'Configurar sincronização da empresa',
    description: 'Permite configurar a sincronização de dados da empresa.',
    channel: 'web',
  },
  canManageCompanyMembers: {
    label: 'Gerenciar vínculos de empresa',
    description: 'Permite administrar os vínculos de usuários com empresas.',
    channel: 'web',
  },
  canViewCompanyStructure: {
    label: 'Ver estrutura da empresa',
    description: 'Permite consultar empresas, unidades e seus vínculos.',
    channel: 'web',
  },
  canManageGlobalSyncConfig: {
    label: 'Gerenciar a sincronização global',
    description:
      'Permite editar e publicar o filtro global de sincronização com o TSE. Só superadmin Pagana.',
    channel: 'web',
  },
  canViewDetailedStatement: {
    label: 'Ver extrato detalhado',
    description: 'Permite consultar e exportar o extrato detalhado, com valor por voucher e total.',
    channel: 'web',
  },
  canReplayTseRecords: {
    label: 'Reenviar registros do TSE',
    description:
      'Permite reenviar ao Elo registros específicos do TSE por chave (somente superadmin Pagana).',
    channel: 'web',
  },
  canViewTenantWideStatements: {
    label: 'Ver o extrato do tenant inteiro',
    description:
      'Para a central que vê o tenant inteiro: Repasse, Pendências e o aging do Início leem o extrato com as exceções, sem o corte por empresa ou sala. Só tem efeito se todas as empresas do vínculo forem inteiras, sem recorte por sala (somente superadmin Pagana).',
    channel: 'web',
  },
  canManageStatementWindows: {
    label: 'Gerenciar janelas de fechamento',
    description:
      'Permite consultar as janelas de fechamento dos parceiros e alterar o dia de fechamento de cada um.',
    channel: 'web',
  },
}
