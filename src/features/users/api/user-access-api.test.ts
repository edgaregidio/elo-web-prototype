import { describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { setUserCities, setUserMembership } from './user-access-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('user-access-api', () => {
  it('substitui a lista completa de salas do vínculo', () => {
    void setUserMembership('user-1', 'company-1', ['unit-1', 'unit-2'])
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/memberships/company-1', {
      method: 'PUT',
      body: { unitIds: ['unit-1', 'unit-2'] },
    })
  })

  it('envia uma lista vazia para retornar às cidades derivadas das salas', () => {
    void setUserCities('user-1', [])
    expect(apiRequest).toHaveBeenCalledWith('/users/user-1/cities', {
      method: 'PUT',
      body: { cityIds: [] },
    })
  })
})
