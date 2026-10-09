export type StatementStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'PENDING_ATTACHMENT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'PAID'

/** A união completa de `StatementStatus`, na ordem do fluxo de um extrato. */
export const STATEMENT_STATUSES: StatementStatus[] = [
  'OPEN',
  'CLOSED',
  'PENDING_ATTACHMENT',
  'SUBMITTED',
  'IN_REVIEW',
  'APPROVED',
  'REJECTED',
  'PAID',
]

/** Rótulo pt-BR de cada status — fonte única (Início/Financeiro, PP-98). */
export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  OPEN: 'Aberto',
  CLOSED: 'Fechado',
  PENDING_ATTACHMENT: 'Pendente de anexo',
  SUBMITTED: 'Enviado',
  IN_REVIEW: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  PAID: 'Pago',
}

export type StatementTransitionAction =
  'SUBMIT' | 'START_REVIEW' | 'APPROVE' | 'REJECT' | 'MARK_PAID'

export interface StatementListItem {
  id: string
  /**
   * O parceiro, como a lista o devolve — id, nome e cidade.
   *
   * Opcional porque `PartnerDetails` já lia esta lista antes de o resumo
   * existir no contrato; quem depende do nome trata a ausência.
   */
  establishment?: { id: string; name: string; city: string }
  establishmentId: string
  /** Se a nota fiscal já está registrada. Booleano: a lista não resolve o anexo. */
  hasAttachment?: boolean
  period: string
  status: StatementStatus
  consumedCount: number
  exceptionsApprovedCount: number
  totalDueCents: number
  attachment?: StatementAttachment | null
  reason?: string | null
  rejectionReason?: string | null
  closedAt?: string | null
  statusChangedAt: string
  /** A empresa faturada (PP-66). `null` quando não há como resolvê-la. */
  billedTo?: BilledTo | null
  billedToSource?: BilledToSource | null
}

export interface StatementAttachment {
  key: string
  present: boolean
  url?: string
}

export interface StatementDetail {
  id: string
  establishmentId: string
  period: string
  status: StatementStatus
  consumedCount: number
  consumedTotalCents: number
  exceptionsApprovedCount: number
  exceptionsTotalCents: number
  totalDueCents: number
  attachment: StatementAttachment | null
  reason?: string | null
  rejectionReason?: string | null
  closedAt?: string | null
  statusChangedAt: string
  /** A empresa faturada (PP-66). `null` quando não há como resolvê-la. */
  billedTo?: BilledTo | null
  billedToSource?: BilledToSource | null
}

export interface ListStatementsParams {
  establishment?: string
  period?: string
  status?: StatementStatus
  limit?: number
  offset?: number
}

export interface TransitionStatementInput {
  action: StatementTransitionAction
  reason?: string
  /** Obrigatória em `APPROVE` (PP-70). Nunca devolvida, nunca guardada. */
  password?: string
}

export interface AttachStatementInput {
  key: string
}

/** De onde o CNPJ faturado foi resolvido (PP-66). */
export type BilledToSource = 'ESTABLISHMENT' | 'ISSUER_COMPANY'

/**
 * A empresa faturada de um extrato (PP-66).
 *
 * `cnpj` vem **sem formatação**, exatamente como cadastrado: a API não formata
 * de propósito, para que nenhum consumidor precise desformatar para comparar.
 * Formatar é trabalho desta borda.
 */
export interface BilledTo {
  companyId: string
  name: string
  cnpj: string
}

/**
 * As ações que a rota de lote aceita — as de revisão de GAV.
 *
 * `SUBMIT` fica de fora porque é do parceiro e está atrelada a anexar um
 * documento por vez. O servidor deriva este mesmo conjunto da tabela de
 * transições e recusa qualquer outro como corpo malformado.
 */
export type BatchStatementAction = 'START_REVIEW' | 'APPROVE' | 'REJECT' | 'MARK_PAID'

export interface BatchTransitionInput {
  statementIds: string[]
  action: BatchStatementAction
  reason?: string
  /** Só na aprovação. Nunca guardada além do instante da confirmação. */
  password?: string
}

export interface BatchTransitionItem {
  statementId: string
  outcome: 'APPLIED' | 'REFUSED'
  code?: string
  status?: number
  message?: string
}

/**
 * O lote **não** é uma transação: a resposta é 200 mesmo quando todos os itens
 * falharam, e `items` vem na ordem em que os extratos foram pedidos.
 */
export interface BatchTransitionResult {
  items: BatchTransitionItem[]
  applied: number
  refused: number
}
