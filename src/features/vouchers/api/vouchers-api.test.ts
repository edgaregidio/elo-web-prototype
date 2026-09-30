import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  downloadVoucherPdf,
  getVoucher,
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

  it('repassa totals quando presentes, e devolve undefined quando ausentes', async () => {
    const totals = { count: 3, valueCents: 45000, quantitativeCount: 1 }
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [],
      total: 3,
      limit: 1,
      offset: 0,
      totals,
    })
    await expect(listVouchers({ limit: 1 })).resolves.toEqual({
      items: [],
      total: 3,
      limit: 1,
      offset: 0,
      totals,
    })

    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 3, limit: 1, offset: 0 })
    const semTotals = await listVouchers({ limit: 1 })
    expect(semTotals.totals).toBeUndefined()

    vi.mocked(apiRequest).mockResolvedValueOnce([])
    const cru = await listVouchers()
    expect(cru.items).toEqual([])
    expect(cru.totals).toBeUndefined()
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
