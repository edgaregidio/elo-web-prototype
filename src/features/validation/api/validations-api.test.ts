import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { readVoucher } from './validations-api'

vi.mock('../../../lib/api/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api/api-client')>()
  return { ...actual, apiRequest: vi.fn() }
})

describe('readVoucher', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('faz POST /validations READ, offline false, com o payload íntegro', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ outcome: 'SUCCESS' })
    await readVoucher({
      idempotency_key: 'k1',
      occurred_at: '2026-10-28T10:00:00.000Z',
      method: 'QR',
      qr_payload: 'a.b',
    })
    expect(apiRequest).toHaveBeenCalledWith('/validations', {
      method: 'POST',
      op: 'validation.read',
      body: {
        idempotency_key: 'k1',
        occurred_at: '2026-10-28T10:00:00.000Z',
        method: 'QR',
        qr_payload: 'a.b',
        action: 'READ',
        offline: false,
      },
    })
  })
})
