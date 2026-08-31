import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  downloadVoucherPdf,
  getVoucher,
  listVouchers,
  sendVoucherEmail,
  validateVoucher,
} from './vouchers-api'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
  createRequestUrl: (path: string) => `/api${path}`,
}))

describe('vouchersApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('leva o filtro de tipo de beneficiário para a query da listagem', () => {
    void listVouchers({ beneficiaryKind: 'COMPANY' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers?beneficiaryKind=COMPANY', {
      op: 'voucher.list',
    })
  })

  it('mapeia as rotas de consulta de vouchers', () => {
    void listVouchers()
    void listVouchers({ status: 'AVAILABLE', period: '2026-03', sort: '-issuedAt' })
    void getVoucher('K7M2QX')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/vouchers', { op: 'voucher.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/vouchers?status=AVAILABLE&period=2026-03&sort=-issuedAt',
      { op: 'voucher.list' },
    )
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/vouchers/K7M2QX', { op: 'voucher.get' })
  })

  it('mapeia a rota de validação de voucher', () => {
    const input = { voucherCode: 'K7M2QX' }
    void validateVoucher(input)

    expect(apiRequest).toHaveBeenCalledWith('/verifications', {
      op: 'voucher.validate',
      method: 'POST',
      body: input,
    })
  })

  it('mapeia a rota de envio de e-mail do voucher', () => {
    void sendVoucherEmail({ voucherId: 'v-123', email: 'override@example.com' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers/v-123/send-email', {
      op: 'voucher.sendEmail',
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
