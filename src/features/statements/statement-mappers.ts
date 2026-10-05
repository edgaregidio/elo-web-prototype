import type { BilledTo, StatementAttachment, StatementDetail, StatementStatus } from './types/statement.types'

/**
 * Os campos que toda tela funde de volta num extrato depois de uma ação da NF
 * ou de uma transição — extraído porque a mesma lista de seis campos estava
 * colada em quatro lugares (`PartnerDetails.mergeStatementDetail`, os dois
 * handlers de "Ver Detalhes" e `MonthlyClosing.handleNfChanged`). A cópia é
 * onde o `hasAttachment` perdia o `?? false` e o `period` ficava de fora.
 */
export interface StatementDetailPatch {
  status: StatementStatus
  attachment: StatementAttachment | null
  /**
   * Espelha `attachment?.present`, nunca `undefined`: um `undefined` aqui faz
   * `approvalBlockersFor` tratar a falta de NF como "não sei" e deixar de
   * bloquear a aprovação.
   */
  hasAttachment: boolean
  totalDueCents: number
  billedTo?: BilledTo | null
  rejectionReason?: string | null
}

export function statementDetailPatch(detail: StatementDetail): StatementDetailPatch {
  return {
    status: detail.status,
    attachment: detail.attachment,
    hasAttachment: detail.attachment?.present ?? false,
    totalDueCents: detail.totalDueCents,
    billedTo: detail.billedTo,
    rejectionReason: detail.reason ?? detail.rejectionReason,
  }
}
