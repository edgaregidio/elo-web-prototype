/** One entry per DataTable-based list — the key `ListPreference` rows are keyed on. */
export const LIST_IDS = {
  vouchers: 'vouchers',
  partners: 'partners',
  users: 'users',
  financeQueue: 'finance-queue',
  // Uma por preset de brindes: as três páginas têm conjuntos de colunas
  // diferentes, e uma preferência compartilhada misturaria colunas de um
  // preset na ordem do outro.
  beneficiariesPj: 'beneficiaries-pj',
  beneficiariesCasais: 'beneficiaries-casais',
  beneficiariesFuncionarios: 'beneficiaries-funcionarios',
  partnerFinancial: 'partner-financial',
  partnerBenefits: 'partner-benefits',
  partnerUsers: 'partner-users',
  // PP-108 — auditoria, eventos de segurança e exceções manuais.
  auditTrail: 'audit-trail',
  securityEvents: 'security-events',
  exceptions: 'exceptions',
  // PP-24 — a caixa de notificações (`/notificacoes`).
  notifications: 'notifications',
  // PP-512 — extratos da área do parceiro (`/parceiro/extratos`).
  partnerStatements: 'partner-statements',
  // PP-514 — equipe do estabelecimento (`/parceiro/equipe`).
  partnerTeam: 'partner-team',
  // PP-68 — janelas de fechamento dos parceiros (`/financeiro/janelas`).
  statementWindows: 'statement-windows',
} as const

export type ListId = (typeof LIST_IDS)[keyof typeof LIST_IDS]
