import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { listSecurityEvents } from './security-events-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('listSecurityEvents', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('sem filtros, chama GET /security-events sem parâmetros', () => {
    void listSecurityEvents()
    expect(apiRequest).toHaveBeenCalledWith('/security-events?', { op: 'securityEvent.list' })
  })

  it('filtra por tipo, voucher, estabelecimento e período', () => {
    void listSecurityEvents({
      type: 'SIGNATURE_FAILURE',
      voucherId: 'v-1',
      establishmentId: 'est-1',
      occurredFrom: '2026-10-01',
      occurredTo: '2026-10-31',
      sort: '-occurredAt',
      limit: 20,
      offset: 40,
    })
    expect(apiRequest).toHaveBeenCalledWith(
      '/security-events?type=SIGNATURE_FAILURE&voucherId=v-1&establishmentId=est-1&occurredFrom=2026-10-01&occurredTo=2026-10-31&sort=-occurredAt&limit=20&offset=40',
      { op: 'securityEvent.list' },
    )
  })
})
