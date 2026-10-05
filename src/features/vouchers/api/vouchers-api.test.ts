import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, shouldNotifyHealth } from '../../../lib/api/api-client'
import { subscribeToApiUnavailable } from '../../../lib/api/api-events'
import { NetworkError, TimeoutError } from '../../../lib/api/api-error'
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
  DEFAULT_TIMEOUT_MS: 15_000,
  shouldNotifyHealth: vi.fn(
    (error: { isNetworkError?: boolean; isServerError?: boolean }) =>
      !!error.isNetworkError || !!error.isServerError,
  ),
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

  /**
   * `downloadVoucherPdf` usa `fetch` direto, fora de `apiRequest` — antes
   * desta correção, uma falha sem resposta (sem rede/DNS/CORS) virava um
   * `TypeError` cru, sem timeout e sem acionar `reportApiUnavailable()`:
   * `notifyApiError` cala o toast por engano (`isReportedGlobally` decide só
   * pelo formato do erro) e o banner `SystemUnavailable` também não sobe.
   * Ver RC do PR #61.
   */
  it('falha de rede no download do PDF vira NetworkError e aciona o aviso de indisponibilidade', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))

    const onApiUnavailable = vi.fn()
    const unsubscribe = subscribeToApiUnavailable(onApiUnavailable)

    const error = await downloadVoucherPdf('v-123').catch((e: unknown) => e)
    unsubscribe()

    expect(error).toBeInstanceOf(NetworkError)
    expect(error).not.toBeInstanceOf(TimeoutError)
    expect(onApiUnavailable).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })

  it('um 5xx no download do PDF aciona o aviso de indisponibilidade', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: () => Promise.reject(new Error('not json')),
    } as Response)

    const onApiUnavailable = vi.fn()
    const unsubscribe = subscribeToApiUnavailable(onApiUnavailable)

    const error = await downloadVoucherPdf('v-123').catch((e: unknown) => e)
    unsubscribe()

    expect((error as { status?: number }).status).toBe(503)
    expect(vi.mocked(shouldNotifyHealth)).toHaveBeenCalled()
    expect(onApiUnavailable).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })
})
