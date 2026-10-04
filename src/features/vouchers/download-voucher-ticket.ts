import { notify } from '../../components/@core/CustomToast'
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
    notify.error(
      'Erro no PDF',
      err instanceof Error && err.message ? err.message : 'Falha ao baixar o PDF.',
    )
  }
}
