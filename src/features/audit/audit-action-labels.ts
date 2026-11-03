/**
 * Ação em pt-BR, por `action` do `GET /audit` (PP-108). Lista derivada dos
 * descritores do backend (`audit-descriptors.ts`, os 13 produtores pela fila
 * `voucher-audit`) mais as escritas síncronas documentadas no CLAUDE.md de
 * `apps/voucher-api` (senha, perfis, política de sincronização, aprovação de
 * extrato). Ação desconhecida aparece crua — nunca quebra a tela.
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'voucher.issued': 'Voucher emitido',
  'voucher.consumed': 'Voucher consumido',
  'voucher.consumption_reattributed': 'Consumo reatribuído',
  'voucher.expired': 'Voucher expirado',
  'voucher.reverted': 'Voucher revertido',
  'voucher.cancelled': 'Voucher cancelado',
  'validation.rejected': 'Validação recusada',
  'security.event.raised': 'Evento de segurança registrado',
  'exception.opened': 'Exceção aberta',
  'exception.adjudicated': 'Exceção adjudicada',
  'statement.closed': 'Extrato fechado',
  'statement.status_changed': 'Status do extrato alterado',
  'statement.approval_confirmed': 'Aprovação do extrato confirmada',
  'statement.attachment_added': 'Anexo adicionado ao extrato',
  'statement.attachment_removed': 'Anexo removido do extrato',
  'voucher.expiry_extended': 'Validade do voucher prorrogada',
  'user.email_verified': 'E-mail verificado',
  'partner_account.entry_recorded': 'Lançamento na conta do parceiro',
  'user.password_change_required': 'Troca de senha exigida',
  'user.temporary_password_issued': 'Senha temporária emitida',
  'user.password_changed': 'Senha alterada',
  'user.password_set_by_admin': 'Senha definida por administrador',
  'user.password_reset_requested': 'Redefinição de senha solicitada',
  'user.password_reset_completed': 'Redefinição de senha concluída',
  'user.refresh_token_reused': 'Sessão reutilizada (possível roubo de token)',
  'user.permissions_granted': 'Permissões concedidas',
  'user.permission_revoked': 'Permissão revogada',
  'user.additional_permissions_revoked': 'Permissões adicionais revogadas',
  'user.profile_changed': 'Perfil do usuário alterado',
  'user.converted': 'Usuário convertido',
  'user.email_change_requested': 'Troca de e-mail solicitada',
  'user.email_change_cancelled': 'Troca de e-mail cancelada',
  'user.email_changed': 'E-mail alterado',
  'user.email_set_by_admin': 'E-mail definido por administrador',
  'user.email_blocked_unverified': 'E-mail bloqueado por falta de verificação',
  'sync.policy.changed': 'Política de sincronização alterada',
  'profile.created': 'Perfil criado',
  'profile.updated': 'Perfil atualizado',
  'profile.archived': 'Perfil arquivado',
  'profile.deleted': 'Perfil excluído',
}

export function describeAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action
}

/**
 * Entidades do catálogo (`audit-descriptors.ts` + as escritas síncronas).
 * `MonthlyStatement` e `Statement` são nomes distintos no backend para o
 * mesmo domínio (herança do fluxo antigo de aprovação vs. o novo fluxo por
 * fila) — mantidos separados aqui porque é assim que a API grava.
 */
export const AUDIT_ENTITIES = [
  'Voucher',
  'ValidationEvent',
  'SecurityEvent',
  'Exception',
  'Statement',
  'MonthlyStatement',
  'PartnerAccountEntry',
  'User',
  'Role',
  'SyncPolicy',
] as const

const ENTITY_LABELS: Record<string, string> = {
  Voucher: 'Voucher',
  ValidationEvent: 'Tentativa de validação',
  SecurityEvent: 'Evento de segurança',
  Exception: 'Exceção',
  Statement: 'Extrato',
  // Rótulo distinto: no filtro da Trilha as duas viram opções separadas, e
  // cada uma traz só metade do histórico do extrato.
  MonthlyStatement: 'Extrato (aprovação com senha)',
  PartnerAccountEntry: 'Lançamento do parceiro',
  User: 'Usuário',
  Role: 'Perfil',
  SyncPolicy: 'Política de sincronização',
}

export function describeAuditEntity(entity: string): string {
  return ENTITY_LABELS[entity] ?? entity
}

/**
 * Rota do objeto, quando existe página dedicada — `null` quando não há
 * (a linha mostra o id cru, sem link). `Exception` usa a página de
 * detalhe que este mesmo ticket (PP-108) cria.
 */
/** A seção de `route-permissions` cujo requisito abre a página de cada entidade. */
export const AUDIT_ENTITY_SECTION: Record<string, string> = {
  Voucher: '/vouchers',
  User: '/usuarios',
  Exception: '/excecoes',
}

export function auditEntityRoute(entity: string, entityId: string): string | null {
  switch (entity) {
    case 'Voucher':
      return `/vouchers/${entityId}`
    case 'User':
      return `/usuarios/${entityId}`
    case 'Exception':
      return `/excecoes/${entityId}`
    default:
      return null
  }
}
