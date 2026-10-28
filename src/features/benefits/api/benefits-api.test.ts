import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { getBenefit, listBenefits, updateBenefit } from './benefits-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('benefitsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de benefícios', () => {
    void listBenefits()
    void getBenefit('benefit-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/benefits', { op: 'benefit.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/benefits/benefit-id-123', { op: 'benefit.get' })
  })

  it('mapeia a atualização de benefícios', () => {
    // A edição leva só `eligibleKinds` (decisão do dono, 02/10): o resto é do
    // TSE e a API recusa com 409 TSE_OWNED_RESOURCE_READ_ONLY.
    const updateInput = { eligibleKinds: ['COUPLE' as const] }

    void updateBenefit('benefit-id-123', updateInput)

    expect(apiRequest).toHaveBeenCalledWith('/benefits/benefit-id-123', {
      op: 'benefit.update',
      method: 'PATCH',
      body: updateInput,
    })
  })
})
