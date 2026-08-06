import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { getVoucher, listVouchers, sendVoucherEmail, validateVoucher } from './vouchers-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('vouchersApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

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

  it('mapeia a rota de validação de voucher', () => {
    const input = { voucherCode: 'K7M2QX' }
    void validateVoucher(input)

    expect(apiRequest).toHaveBeenCalledWith('/verifications', {
      method: 'POST',
      body: input,
    })
  })

  it('mapeia a rota de envio de e-mail do voucher', () => {
    void sendVoucherEmail({ voucherId: 'v-123', email: 'override@example.com' })

    expect(apiRequest).toHaveBeenCalledWith('/vouchers/v-123/send-email', {
      method: 'POST',
      body: { email: 'override@example.com' },
    })
  })
})
