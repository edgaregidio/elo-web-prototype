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
  establishmentId: string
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
}

export interface ListStatementsParams {
  establishment?: string
  period?: string
  /** Intervalo de competência (YYYY-MM): `periodFrom` inclusivo, `periodTo` EXCLUSIVO. */
  periodFrom?: string
  periodTo?: string
  /** Um ou vários status; array vira `status=A&status=B`. */
  status?: StatementStatus | StatementStatus[]
  limit?: number
  offset?: number
}

export interface TransitionStatementInput {
  action: StatementTransitionAction
  reason?: string
}

export interface AttachStatementInput {
  key: string
}
