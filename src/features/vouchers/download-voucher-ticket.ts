import { notify } from '../../components/@core/CustomToast'
import { isSessionEndError } from '../../lib/api/api-client'
import { downloadVoucherPdf } from './api/vouchers-api'
import type { Voucher } from './types/voucher.types'

/**
 * Baixa o ticket em PDF e avisa o resultado — o mesmo na lista e no detalhe,
 * para os dois não divergirem (nome do arquivo, mensagens).
 */
export async function downloadVoucherTicket(voucher: Pick<Voucher, 'id' | 'code'>): Promise<void> {
  try {
    await downloadVoucherPdf(voucher.id, `voucher-${voucher.code || voucher.id.slice(0, 8)}.pdf`)
    notify.success('Download concluído', 'PDF gerado com sucesso.')
  } catch (err) {
    // Sessão encerrada no meio (sumiu ou o refresh foi recusado): o fim de
    // sessão já avisa no login; um "Erro no PDF" por cima seria ruído.
    if (isSessionEndError(err instanceof Error ? err.cause : undefined)) return
    notify.error(
      'Erro no PDF',
      err instanceof Error && err.message ? err.message : 'Falha ao baixar o PDF.',
    )
  }
}
