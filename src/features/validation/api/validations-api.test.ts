import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { consumeBatch, readVoucher } from './validations-api'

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

describe('consumeBatch', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('faz um único POST /validations com um CONSUME por evento, cada um com a sua chave', async () => {
    vi.mocked(apiRequest).mockResolvedValue([])
    await consumeBatch([
      { idempotency_key: 'k1', occurred_at: 't1', method: 'QR', qr_payload: 'a.b' },
      { idempotency_key: 'k2', occurred_at: 't2', method: 'QR', qr_payload: 'c.d' },
    ])
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith('/validations', {
      method: 'POST',
      op: 'validation.consume',
      body: [
        {
          idempotency_key: 'k1',
          occurred_at: 't1',
          method: 'QR',
          qr_payload: 'a.b',
          action: 'CONSUME',
          offline: false,
        },
        {
          idempotency_key: 'k2',
          occurred_at: 't2',
          method: 'QR',
          qr_payload: 'c.d',
          action: 'CONSUME',
          offline: false,
        },
      ],
    })
  })
})
