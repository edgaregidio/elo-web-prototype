import type { StatementStatus } from '../../statements/types/statement.types'

/**
 * A situação da NF de um parceiro (PP-138) — a PIOR entre os extratos do
 * último período fechado. `OPEN_WINDOW` é o parceiro que nunca fechou.
 */
export type StatementWindowSituation =
  'AWAITING_INVOICE' | 'INVOICE_RECEIVED' | 'SETTLED' | 'OPEN_WINDOW'

export const STATEMENT_WINDOW_SITUATIONS: readonly StatementWindowSituation[] = [
  'AWAITING_INVOICE',
  'INVOICE_RECEIVED',
  'SETTLED',
  'OPEN_WINDOW',
]

/** Um extrato do último período fechado: um por sala, mais o sem sala (PP-197). */
export interface StatementWindowStatement {
  statementId: string
  salesUnit: { id: string; name: string } | null
  company: { id: string; name: string; acronym: string | null; document: string | null }
  status: StatementStatus
  hasAttachment: boolean
}

export interface StatementWindowClosedPeriod {
  /** `AAAA-MM`. */
  period: string
  closedAt: string | null
  statements: StatementWindowStatement[]
}

/** Uma linha de `GET /statement-windows` e a resposta do `PATCH`. */
export interface StatementWindow {
  establishmentId: string
  name: string
  /**
   * Dia VIGENTE no período corrente; `null` = último dia do mês. Não é o
   * `statementClosingDay` de `/establishments`, que é o CONFIGURADO.
   */
  statementClosingDay: number | null
  /** Dia agendado; só tem sentido com `effectiveFrom` preenchido. */
  pendingClosingDay: number | null
  /** Primeiro período da troca agendada; `null` sem troca. */
  effectiveFrom: string | null
  currentPeriod: string
  /** Fim EXCLUSIVO (UTC) do período corrente — ver `closingDateOf`. */
  nextStatementCloseAt: string
  billingCompany: { id: string; name: string; document: string | null } | null
  situation: StatementWindowSituation
  lastClosedPeriod: StatementWindowClosedPeriod | null
}

/**
 * `CLOSED_EARLY` (PP-355): o período `effectiveFrom` foi encerrado antes do
 * dia; o dia não muda (`from` = `to`) e as datas vêm em `earlyClose`.
 */
export type ClosingDayChange = 'SCHEDULED' | 'SCHEDULE_CANCELLED' | 'CLOSED_EARLY'

/** Datas `AAAA-MM-DD` do encerramento antecipado (PP-355). */
export interface StatementWindowHistoryEarlyClose {
  period: string
  endDate: string
  originalEndDate: string
  reason: string
}

export interface StatementWindowHistoryEntry {
  changedAt: string
  changedBy: { id: string; name: string | null }
  change: ClosingDayChange
  from: number | null
  to: number | null
  effectiveFrom: string
  /** Só em `CLOSED_EARLY`. */
  earlyClose?: StatementWindowHistoryEarlyClose | null
}

export interface ListStatementWindowsParams {
  search?: string
  situation?: StatementWindowSituation
  /** `1`…`31` ou `last`. */
  closingDay?: string
  /** A API só ordena por nome. */
  sort?: string
  limit?: number
  offset?: number
}
