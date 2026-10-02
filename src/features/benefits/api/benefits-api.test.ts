import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import { createBenefit, getBenefit, listBenefits, updateBenefit } from './benefits-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('benefitsApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de benefícios', () => {
    void listBenefits()
    void getBenefit('benefit-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/benefits')
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/benefits/benefit-id-123')
  })

  it('mapeia criação e atualização de benefícios', () => {
    const createInput = {
      name: 'Vale Refeição 50',
      valueOptionsCents: [5000, 10000],
      establishmentId: 'est-123',
      defaultValidityDays: 7,
    }
    // Só o MAPEAMENTO da rota (método, caminho e corpo). Não diz que a edição
    // funciona: a API antiga descarta `valueOptionsCents` em silêncio (200 sem
    // mudar) e a API nova recusa com 409 TSE_OWNED_RESOURCE_READ_ONLY, para
    // qualquer benefício — ver benefit.types.ts.
    const updateInput = { valueOptionsCents: [6000] }

    void createBenefit(createInput)
    void updateBenefit('benefit-id-123', updateInput)

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/benefits', {
      method: 'POST',
      body: createInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/benefits/benefit-id-123', {
      method: 'PATCH',
      body: updateInput,
    })
  })
})
