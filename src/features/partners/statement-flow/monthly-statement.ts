import { attachmentAvailability, statementDetailPatch } from '../../statements/statement-mappers'
import type {
  BilledTo,
  StatementAttachment,
  StatementDetail,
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
  /** `YYYY-MM`, cru — `month` já é o nome localizado; isto é para o nome do arquivo da NF. */
  period: string
  consumedGifts: number
  /**
   * Referências quantitativas do mês (PP-94/PP-95): fora de `consumedGifts` e
   * da fatura, mostradas à parte como "+ Q quantitativos".
   */
  quantitativeCount: number
  /** Em centavos — `formatCentsBRL` (`lib/format`) formata, nunca `toLocaleString` aqui. */
  invoiceAmountCents: number
  invoiceCode: string
  status: StatementStatus
  attachment?: StatementAttachment | null
  rejectionReason?: string | null
  /** A empresa faturada (PP-66). Bloqueia a aprovação quando ausente. */
  billedTo?: BilledTo | null
  /**
   * Há NF e o arquivo não foi dado como ausente — é o que `approvalBlockersFor`
   * lê. `undefined` só quando a fonte (a lista) não diz nada sobre o anexo.
   */
  hasAttachment?: boolean
}

/** Os campos que `StatementListItem` e `StatementDetail` têm em comum e a tela usa. */
export type StatementSource = Pick<
  StatementListItem,
  | 'id'
  | 'period'
  | 'consumedCount'
  | 'quantitativeCount'
  | 'totalDueCents'
  | 'status'
  | 'reason'
  | 'rejectionReason'
  | 'billedTo'
  | 'hasAttachment'
> & { attachment?: StatementAttachment | null }

export function toMonthlyStatement(stmt: StatementSource): MonthlyStatement {
  const [, monthNum] = stmt.period.split('-')
  const monthIndex = parseInt(monthNum, 10) - 1

  return {
    id: stmt.id,
    month: STATEMENT_MONTHS[monthIndex] ?? stmt.period,
    period: stmt.period,
    consumedGifts: stmt.consumedCount,
    quantitativeCount: stmt.quantitativeCount ?? 0,
    invoiceAmountCents: stmt.totalDueCents,
    invoiceCode: `FAT-${stmt.period}`,
    status: stmt.status,
    attachment: stmt.attachment,
    rejectionReason: rejectionReasonOf(stmt),
    billedTo: stmt.billedTo,
    hasAttachment:
      stmt.hasAttachment ??
      (stmt.attachment ? attachmentAvailability(stmt.attachment) !== 'ABSENT' : undefined),
  }
}

/** Os campos que uma resposta de `GET /statements/{id}` (ou de uma ação da NF) atualiza. */
function detailPatch(detail: StatementDetail): Partial<MonthlyStatement> {
  const patch = statementDetailPatch(detail)
  return {
    status: patch.status,
    attachment: patch.attachment,
    hasAttachment: patch.hasAttachment,
    invoiceAmountCents: patch.totalDueCents,
    billedTo: patch.billedTo,
    rejectionReason: patch.rejectionReason ?? null,
  }
}

/**
 * Monta a linha a partir do DETALHE. Diferente da lista, o detalhe RESOLVE o
 * anexo: `attachment: null` é "não há NF" e vira `hasAttachment: false` — se
 * virasse `undefined` ("não sei"), o modal de aprovação deixaria aprovar
 * (irreversível) um extrato sem nota fiscal.
 */
export function detailToMonthlyStatement(detail: StatementDetail): MonthlyStatement {
  return { ...toMonthlyStatement(detail), ...detailPatch(detail) }
}

/** Funde a resposta de uma ação da NF (`StatementInvoicePanel`) de volta na linha aberta. */
export function mergeStatementDetail(
  prev: MonthlyStatement | null,
  detail: StatementDetail,
): MonthlyStatement | null {
  return prev?.id === detail.id ? { ...prev, ...detailPatch(detail) } : prev
}
