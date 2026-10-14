import type {
  BilledTo,
  StatementAttachment,
  StatementAttachmentStatus,
  StatementDetail,
  StatementStatus,
} from './types/statement.types'

/**
 * A disponibilidade do arquivo, pelo `status` (PP-62) e, numa API que ainda
 * não o manda, pelo `present` antigo. Nunca leia `present` direto: ele some
 * em `UNAVAILABLE`, e `!present` trataria "o storage não respondeu" como
 * "arquivo não encontrado".
 */
export function attachmentAvailability(
  attachment: StatementAttachment,
): StatementAttachmentStatus {
  return attachment.status ?? (attachment.present ? 'PRESENT' : 'ABSENT')
}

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
   * Há NF registrada e o arquivo não foi dado como ausente, nunca `undefined`:
   * um `undefined` aqui faz `approvalBlockersFor` tratar a falta de NF como
   * "não sei" e deixar de bloquear a aprovação. `UNAVAILABLE` conta como NF:
   * a chave existe, só o storage não respondeu agora.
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
    hasAttachment:
      detail.attachment !== null && attachmentAvailability(detail.attachment) !== 'ABSENT',
    totalDueCents: detail.totalDueCents,
    billedTo: detail.billedTo,
    rejectionReason: detail.reason ?? detail.rejectionReason,
  }
}
