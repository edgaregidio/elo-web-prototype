import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  approveGrantRequest,
  cancelGrantRequest,
  createGrantRequest,
  listGrantRequests,
  rejectGrantRequest,
} from './grant-requests-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('grant-requests-api', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lista com o filtro de status quando informado', () => {
    void listGrantRequests('PENDING')
    expect(apiRequest).toHaveBeenCalledWith('/grant-requests?limit=100&status=PENDING')
  })

  it('lista sem filtro de status', () => {
    void listGrantRequests()
    expect(apiRequest).toHaveBeenCalledWith('/grant-requests?limit=100')
  })

  it('cria o pedido para o usuário da central', () => {
    const input = {
      permissions: ['canReviewStatements' as const],
      expiresAt: '2030-01-01T00:00:00.000Z',
      justification: 'Cobertura de férias',
    }
    void createGrantRequest('u1', input)
    expect(apiRequest).toHaveBeenCalledWith('/users/u1/grant-requests', {
      method: 'POST',
      body: input,
    })
  })

  it('aprova e recusa com nota opcional, e cancela sem body', () => {
    void approveGrantRequest('r1')
    expect(apiRequest).toHaveBeenLastCalledWith('/grant-requests/r1/approve', {
      method: 'POST',
      body: {},
    })
    void rejectGrantRequest('r1', 'fora do escopo')
    expect(apiRequest).toHaveBeenLastCalledWith('/grant-requests/r1/reject', {
      method: 'POST',
      body: { note: 'fora do escopo' },
    })
    void cancelGrantRequest('r1')
    expect(apiRequest).toHaveBeenLastCalledWith('/grant-requests/r1/cancel', { method: 'POST' })
  })
})
