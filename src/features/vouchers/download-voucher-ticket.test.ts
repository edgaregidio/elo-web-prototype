import { afterEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../../components/@core/CustomToast'
import { downloadVoucherPdf } from './api/vouchers-api'
import { downloadVoucherTicket } from './download-voucher-ticket'
import { SessionGoneError } from '../../lib/api/api-client'
import { ApiError } from '../../lib/api/api-error'
import { clearTokens, saveTokens } from '../auth/storage/token-store'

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

  it('sessão encerrada no meio (sumiu ou refresh recusado): sem "Erro no PDF" — o fim de sessão já avisa', async () => {
    clearTokens('expired')
    const pdfFailure = (cause: unknown) =>
      new Error('Não foi possível baixar o PDF do voucher.', { cause })

    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(pdfFailure(new SessionGoneError()))
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(
      pdfFailure(new ApiError({ message: 'x', status: 401, responseBody: { statusCode: 401 } })),
    )
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(
      pdfFailure(new ApiError({ message: 'x', status: 403 })),
    )
    await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
    expect(notify.error).not.toHaveBeenCalled()
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('403 do próprio PDF com a sessão viva continua mostrando o erro', async () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' })
    try {
      vi.mocked(downloadVoucherPdf).mockRejectedValueOnce(
        new Error('Não foi possível baixar o PDF do voucher.', {
          cause: new ApiError({ message: 'x', status: 403 }),
        }),
      )
      await downloadVoucherTicket({ id: 'abcdef1234', code: 'K7M2QX' })
      expect(notify.error).toHaveBeenCalledWith(
        'Erro no PDF',
        'Não foi possível baixar o PDF do voucher.',
      )
    } finally {
      clearTokens()
    }
  })
})
