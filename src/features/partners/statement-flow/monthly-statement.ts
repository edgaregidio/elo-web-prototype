import type {
  StatementAttachment,
  StatementListItem,
  StatementStatus,
} from '../../statements/types/statement.types'
import { rejectionReasonOf } from '../rejection-reason'

export const STATEMENT_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** Linha de extrato como a tela do parceiro a mostra (lista, modais, popover). */
export type MonthlyStatement = {
  id: string
  month: string
  consumedGifts: number
  /** Em centavos — `formatCentsBRL` (`lib/format`) formata, nunca `toLocaleString` aqui. */
  invoiceAmountCents: number
  invoiceCode: string
  status: StatementStatus
  attachment?: StatementAttachment | null
  rejectionReason?: string | null
}

/** Os campos que `StatementListItem` e `StatementDetail` têm em comum e a tela usa. */
export type StatementSource = Pick<
  StatementListItem,
  'id' | 'period' | 'consumedCount' | 'totalDueCents' | 'status' | 'reason' | 'rejectionReason'
> & { attachment?: StatementAttachment | null }

export function toMonthlyStatement(stmt: StatementSource): MonthlyStatement {
  const [, monthNum] = stmt.period.split('-')
  const monthIndex = parseInt(monthNum, 10) - 1

  return {
    id: stmt.id,
    month: STATEMENT_MONTHS[monthIndex] ?? stmt.period,
    consumedGifts: stmt.consumedCount,
    invoiceAmountCents: stmt.totalDueCents,
    invoiceCode: `FAT-${stmt.period}`,
    status: stmt.status,
    attachment: stmt.attachment,
    rejectionReason: rejectionReasonOf(stmt),
  }
}
