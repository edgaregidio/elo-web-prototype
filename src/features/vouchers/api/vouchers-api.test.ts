import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  downloadVoucherPdf,
  getVoucher,
  getVoucherNotifications,
  getVoucherTimeline,
  getVoucherTse,
  issueVoucher,
  listVouchers,
  sendVoucherEmail,
} from './vouchers-api'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
  createRequestUrl: (path: string) => `/api${path}`,
}))

describe('vouchersApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('leva o filtro de tipo de beneficiário para a query da listagem', () => {
    void listVouchers({ beneficiaryKind: 'COMPANY' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers?beneficiaryKind=COMPANY')
  })

  it('mapeia as rotas de consulta de vouchers', () => {
    void listVouchers()
    void listVouchers({ status: 'AVAILABLE', period: '2026-03', sort: '-issuedAt' })
    void getVoucher('K7M2QX')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers')
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/vouchers?status=AVAILABLE&period=2026-03&sort=-issuedAt',
    )
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/vouchers/K7M2QX')
  })

  it('codifica id/código no caminho (sem "/", "?" ou "#" crus)', () => {
    for (const raw of ['a/b', 'x?y=1', 'z#w', 'a/../b', '%2e%2e']) {
      vi.mocked(apiRequest).mockReset()
      const enc = encodeURIComponent(raw)
      void getVoucher(raw)
      void getVoucherTimeline(raw)
      void getVoucherNotifications(raw)
      void getVoucherTse(raw)
      void sendVoucherEmail({ voucherId: raw })
      expect(vi.mocked(apiRequest).mock.calls.map((c) => c[0])).toEqual([
        `/vouchers/${enc}`,
        `/vouchers/${enc}/timeline`,
        `/vouchers/${enc}/notifications`,
        `/vouchers/${enc}/tse`,
        `/vouchers/${enc}/send-email`,
      ])
    }
  })

  it('recusa "." e ".." como id (segmento de ponto que o URL resolveria), sem chamar a API', async () => {
    for (const raw of ['.', '..']) {
      await expect(getVoucher(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherTimeline(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherNotifications(raw)).rejects.toMatchObject({ status: 404 })
      await expect(getVoucherTse(raw)).rejects.toMatchObject({ status: 404 })
      await expect(sendVoucherEmail({ voucherId: raw })).rejects.toMatchObject({ status: 404 })
      await expect(downloadVoucherPdf(raw)).rejects.toMatchObject({ status: 404 })
    }
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('codifica o id no caminho do PDF', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
    await downloadVoucherPdf('a/b?c#d').catch(() => undefined)
    expect(fetchSpy.mock.calls[0][0]).toBe(`/api/vouchers/${encodeURIComponent('a/b?c#d')}/pdf`)
    fetchSpy.mockRestore()
  })

  it('leva empresa emissora e sala de vendas no corpo da emissão, e só quando informadas', () => {
    void issueVoucher({ beneficiaryId: 'b1', benefitId: 'bf1' })
    void issueVoucher({
      beneficiaryId: 'b1',
      benefitId: 'bf1',
      origin: 'MANUAL_EXCEPTION',
      issuerCompanyId: 'c-par',
      salesUnitId: 'u-dia',
    })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers', {
      method: 'POST',
      body: { beneficiaryId: 'b1', benefitId: 'bf1', origin: 'CORPORATE' },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/vouchers', {
      method: 'POST',
      body: {
        beneficiaryId: 'b1',
        benefitId: 'bf1',
        origin: 'MANUAL_EXCEPTION',
        issuerCompanyId: 'c-par',
        salesUnitId: 'u-dia',
      },
    })
  })

  it('mapeia a rota de envio de e-mail do voucher', () => {
    void sendVoucherEmail({ voucherId: 'v-123', email: 'override@example.com' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers/v-123/send-email', {
      method: 'POST',
      body: { email: 'override@example.com' },
    })
  })

  it('solicita o PDF do voucher via downloadVoucherPdf', async () => {
    const mockBlob = new Blob(['pdf-content'], { type: 'application/pdf' })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      blob: () => Promise.resolve(mockBlob),
    } as Response)

    URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/pdf')
    URL.revokeObjectURL = vi.fn()

    await downloadVoucherPdf('v-123')
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/vouchers/v-123/pdf'),
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: 'application/pdf',
        }),
      }),
    )
    fetchSpy.mockRestore()
  })
})
