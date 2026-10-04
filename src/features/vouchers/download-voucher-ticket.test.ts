import { afterEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../../components/@core/CustomToast'
import { downloadVoucherPdf } from './api/vouchers-api'
import { downloadVoucherTicket } from './download-voucher-ticket'

vi.mock('./api/vouchers-api', () => ({ downloadVoucherPdf: vi.fn() }))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

describe('downloadVoucherTicket — o mesmo download na lista e no detalhe', () => {
  afterEach(() => vi.resetAllMocks())

  it('nomeia o arquivo pelo código e avisa o sucesso', async () => {
    vi.mocked(downloadVoucherPdf).mockResolvedValue(undefined)
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    expect(downloadVoucherPdf).toHaveBeenCalledWith('abcdef1234', 'voucher-K7M2QX.pdf')
    expect(notify.success).toHaveBeenCalledWith('Download concluído', 'PDF gerado com sucesso.')
  })

  it('sem código usa os 8 primeiros caracteres do id', async () => {
    vi.mocked(downloadVoucherPdf).mockResolvedValue(undefined)
    await downloadVoucherTicket({ id: 'abcdef1234', code: '' })
    expect(downloadVoucherPdf).toHaveBeenCalledWith('abcdef1234', 'voucher-abcdef12.pdf')
  })

  it('erro mostra a mensagem dele; sem mensagem, o texto padrão', async () => {
    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(new Error('Sem rede'))
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    expect(notify.error).toHaveBeenLastCalledWith('Erro no PDF', 'Sem rede')

    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce('qualquer coisa')
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    expect(notify.error).toHaveBeenLastCalledWith('Erro no PDF', 'Falha ao baixar o PDF.')

    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(new Error(''))
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    expect(notify.error).toHaveBeenLastCalledWith('Erro no PDF', 'Falha ao baixar o PDF.')
    expect(notify.success).not.toHaveBeenCalled()
  })
})
