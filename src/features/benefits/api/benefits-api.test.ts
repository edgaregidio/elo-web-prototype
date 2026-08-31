import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  createBenefit,
  getBenefit,
  listBenefits,
  removeBenefit,
  updateBenefit,
} from './benefits-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('benefitsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de benefícios', () => {
    void listBenefits()
    void getBenefit('benefit-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/benefits', { op: 'benefit.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/benefits/benefit-id-123', { op: 'benefit.get' })
  })

  it('mapeia criação, atualização e remoção de benefícios', () => {
    const createInput = {
      name: 'Vale Refeição 50',
      valueTierCents: 5000,
      establishmentId: 'est-123',
      defaultValidityDays: 7,
    }
    const updateInput = { valueTierCents: 6000 }

    void createBenefit(createInput)
    void updateBenefit('benefit-id-123', updateInput)
    void removeBenefit('benefit-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/benefits', {
      op: 'benefit.create',
      method: 'POST',
      body: createInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/benefits/benefit-id-123', {
      op: 'benefit.update',
      method: 'PATCH',
      body: updateInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/benefits/benefit-id-123', {
      op: 'benefit.remove',
      method: 'DELETE',
    })
  })
})
