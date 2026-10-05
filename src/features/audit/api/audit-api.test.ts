import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { listAudit } from './audit-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('auditApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('filtra por entidade e id', () => {
    void listAudit({ entity: 'User', entityId: 'u-1', limit: 20 })
    expect(apiRequest).toHaveBeenCalledWith('/audit?entity=User&entityId=u-1&limit=20')
  })

  it('envia offset quando informado', () => {
    void listAudit({ entity: 'User', entityId: 'u-1', limit: 50, offset: 100 })
    expect(apiRequest).toHaveBeenCalledWith('/audit?entity=User&entityId=u-1&limit=50&offset=100')
  })

  it('filtro de ação vai como parâmetro repetido (multi do voucher-api)', () => {
    void listAudit({ entity: 'User', entityId: 'u-1', actions: ['a.x', 'b.y'], limit: 5 })
    expect(apiRequest).toHaveBeenCalledWith(
      '/audit?entity=User&entityId=u-1&action=a.x&action=b.y&limit=5',
    )
  })
})
